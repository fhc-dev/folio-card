export const MAX_WEBHOOK_BODY_BYTES = 256 * 1024;
export const DEFAULT_SIGNATURE_TOLERANCE_SECONDS = 300;

export interface D1LikeRunResult {
  success?: boolean;
  meta?: {
    changes?: number;
  };
}

export interface D1LikePreparedStatement {
  bind(...values: unknown[]): D1LikePreparedStatement;
  run(): Promise<D1LikeRunResult>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
}

export interface D1LikeDatabase {
  prepare(sql: string): D1LikePreparedStatement;
}

export interface PaddleWebhookEnv {
  PADDLE_WEBHOOK_SECRET?: string;
  DB?: D1LikeDatabase;
}

export interface ParsedPaddleSignature {
  ts: number;
  h1: string[];
}

export type PaddleSignatureFailureReason =
  | 'missing_header'
  | 'malformed_header'
  | 'timestamp_out_of_range'
  | 'invalid_signature';

export type PaddleSignatureResult =
  | { ok: true; timestamp: number }
  | { ok: false; reason: PaddleSignatureFailureReason };

export interface PaddleWebhookPayload {
  event_id?: unknown;
  event_type?: unknown;
  occurred_at?: unknown;
  data?: {
    id?: unknown;
    transaction_id?: unknown;
    action?: unknown;
    customer_email?: unknown;
    customer?: {
      email?: unknown;
    };
    custom_data?: {
      tier?: unknown;
    };
    [key: string]: unknown;
  };
}

class PayloadTooLargeError extends Error {
  constructor() {
    super('Webhook payload exceeds 256 KB limit.');
    this.name = 'PayloadTooLargeError';
  }
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8');

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/**
 * Computes a lowercase hex SHA-256 digest using Web Crypto.
 */
export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(input));
  return bytesToHex(new Uint8Array(digest));
}

/**
 * Computes a lowercase hex HMAC-SHA256 signature using Web Crypto.
 */
export async function computeHmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, textEncoder.encode(message));
  return bytesToHex(new Uint8Array(signature));
}

/**
 * Parses a Paddle-Signature header of the form `ts=<unix_seconds>;h1=<hex>[;h1=<hex>...]`.
 * Returns null if the header is missing, malformed, contains duplicate timestamps, or lacks a valid h1.
 */
export function parsePaddleSignatureHeader(header: string): ParsedPaddleSignature | null {
  if (typeof header !== 'string') return null;
  const trimmed = header.trim();
  if (!trimmed) return null;

  const segments = trimmed.split(';');
  let ts: number | null = null;
  const h1: string[] = [];

  for (const rawSegment of segments) {
    const segment = rawSegment.trim();
    if (!segment) continue;

    const eqIndex = segment.indexOf('=');
    if (eqIndex <= 0) return null;

    const key = segment.slice(0, eqIndex).trim();
    const value = segment.slice(eqIndex + 1).trim();
    if (!key || !value) return null;

    if (key === 'ts') {
      if (ts !== null || !/^\d+$/.test(value)) return null;
      const parsed = Number(value);
      if (!Number.isSafeInteger(parsed) || parsed < 0) return null;
      ts = parsed;
    } else if (key === 'h1') {
      if (!hexToBytes(value)) return null;
      h1.push(value.toLowerCase());
    }
  }

  if (ts === null || h1.length === 0) return null;
  return { ts, h1 };
}

/**
 * Constant-time comparison over decoded hex bytes (no early return on byte mismatch).
 */
export function timingSafeEqualHex(a: string, b: string): boolean {
  const bytesA = hexToBytes(a);
  const bytesB = hexToBytes(b);
  if (!bytesA || !bytesB || bytesA.length !== bytesB.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < bytesA.length; i += 1) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

/**
 * Verifies a Paddle webhook signature (`HMAC-SHA256(secret, "${ts}:${rawBody}")`)
 * and enforces timestamp replay tolerance. Supports multiple `h1` values for key rotation.
 */
export async function verifyPaddleSignature(params: {
  rawBody: string;
  signatureHeader: string | null | undefined;
  secret: string;
  nowSeconds?: number;
  toleranceSeconds?: number;
}): Promise<PaddleSignatureResult> {
  const {
    rawBody,
    signatureHeader,
    secret,
    nowSeconds = Math.floor(Date.now() / 1000),
    toleranceSeconds = DEFAULT_SIGNATURE_TOLERANCE_SECONDS,
  } = params;

  if (!signatureHeader || !signatureHeader.trim()) {
    return { ok: false, reason: 'missing_header' };
  }

  const parsed = parsePaddleSignatureHeader(signatureHeader);
  if (!parsed) {
    return { ok: false, reason: 'malformed_header' };
  }

  if (Math.abs(nowSeconds - parsed.ts) > toleranceSeconds) {
    return { ok: false, reason: 'timestamp_out_of_range' };
  }

  if (!secret) {
    return { ok: false, reason: 'invalid_signature' };
  }

  const expectedHex = await computeHmacSha256Hex(secret, `${parsed.ts}:${rawBody}`);

  // Check every candidate h1 without early return.
  let matched = false;
  for (const candidate of parsed.h1) {
    if (timingSafeEqualHex(candidate, expectedHex)) {
      matched = true;
    }
  }

  return matched
    ? { ok: true, timestamp: parsed.ts }
    : { ok: false, reason: 'invalid_signature' };
}

async function readRawBodyWithLimit(request: Request, maxBytes: number): Promise<string> {
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader.trim());
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      void request.body?.cancel().catch(() => {});
      throw new PayloadTooLargeError();
    }
  }

  if (!request.body) {
    const buffer = await request.arrayBuffer();
    if (buffer.byteLength > maxBytes) {
      throw new PayloadTooLargeError();
    }
    return textDecoder.decode(buffer);
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value || value.byteLength === 0) continue;
    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new PayloadTooLargeError();
    }
    chunks.push(value);
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return textDecoder.decode(merged);
}

function jsonResponse(
  payload: Record<string, unknown>,
  status: number,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...(extraHeaders ?? {}),
    },
  });
}

function asNonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function extractTransactionId(eventType: string, data: PaddleWebhookPayload['data']): string | null {
  if (!data || typeof data !== 'object') return null;
  if (eventType.startsWith('transaction.')) {
    return asNonEmptyString(data.id) ?? asNonEmptyString(data.transaction_id);
  }
  if (eventType === 'adjustment.created') {
    return asNonEmptyString(data.transaction_id);
  }
  return asNonEmptyString(data.transaction_id) ?? asNonEmptyString(data.id);
}

function isRevocationEvent(eventType: string, data: PaddleWebhookPayload['data']): boolean {
  if (eventType === 'transaction.refunded') return true;
  if (eventType === 'adjustment.created') {
    const action = asNonEmptyString(data?.action)?.toLowerCase();
    return action === 'refund' || action === 'chargeback';
  }
  return false;
}

/**
 * Shared Web-API handler for Paddle webhooks backed by Cloudflare D1.
 * Fails closed with HTTP 503 whenever `PADDLE_WEBHOOK_SECRET` or `DB` is missing.
 */
export async function handlePaddleWebhookRequest(
  request: Request,
  env: PaddleWebhookEnv,
  options?: { nowSeconds?: number }
): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405, { Allow: 'POST' });
  }

  const secret = env?.PADDLE_WEBHOOK_SECRET?.trim() ?? '';
  const db = env?.DB;
  if (!secret || !db) {
    return jsonResponse({ error: 'Webhook endpoint is not configured.' }, 503);
  }

  let rawBody: string;
  try {
    rawBody = await readRawBodyWithLimit(request, MAX_WEBHOOK_BODY_BYTES);
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return jsonResponse({ error: err.message }, 413);
    }
    return jsonResponse({ error: 'Failed to read request body.' }, 400);
  }

  const nowSeconds = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  const sigResult = await verifyPaddleSignature({
    rawBody,
    signatureHeader: request.headers.get('paddle-signature'),
    secret,
    nowSeconds,
  });

  if (!sigResult.ok) {
    return jsonResponse(
      { error: 'Invalid webhook signature.', reason: sigResult.reason },
      401
    );
  }

  let payload: PaddleWebhookPayload;
  try {
    const parsed: unknown = JSON.parse(rawBody);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return jsonResponse({ error: 'Invalid JSON payload.' }, 400);
    }
    payload = parsed as PaddleWebhookPayload;
  } catch {
    return jsonResponse({ error: 'Invalid JSON payload.' }, 400);
  }

  const eventId = asNonEmptyString(payload.event_id);
  const eventType = asNonEmptyString(payload.event_type);
  if (!eventId || !eventType) {
    return jsonResponse({ error: 'Missing required event_id or event_type.' }, 400);
  }

  const transactionId = extractTransactionId(eventType, payload.data);
  const isCompletion = eventType === 'transaction.completed';
  const isRevocation = isRevocationEvent(eventType, payload.data);
  const initialStatus = isCompletion || isRevocation ? 'processed' : 'ignored';
  const payloadSha256 = await sha256Hex(rawBody);
  const receivedAt = new Date(nowSeconds * 1000).toISOString();

  // Primary idempotency layer: atomically claim event_id.
  const insertEvent = await db
    .prepare(
      `INSERT OR IGNORE INTO webhook_events (event_id, event_type, transaction_id, status, payload_sha256, received_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind(eventId, eventType, transactionId, initialStatus, payloadSha256, receivedAt)
    .run();

  if ((insertEvent.meta?.changes ?? 0) === 0) {
    return jsonResponse({ ok: true, duplicate: true }, 200);
  }

  if (initialStatus === 'ignored') {
    return jsonResponse({ ok: true, ignored: true, event_id: eventId, event_type: eventType }, 200);
  }

  if (!transactionId) {
    await db
      .prepare(`UPDATE webhook_events SET status = 'failed' WHERE event_id = ?`)
      .bind(eventId)
      .run();
    return jsonResponse({ error: 'Missing transaction id for webhook event.' }, 400);
  }

  try {
    if (isCompletion) {
      const rawEmail =
        typeof payload.data?.customer?.email === 'string'
          ? payload.data.customer.email
          : typeof payload.data?.customer_email === 'string'
            ? payload.data.customer_email
            : '';
      const normalizedEmail = rawEmail.trim().toLowerCase();
      const customerEmailHash = await sha256Hex(normalizedEmail);
      const tier = asNonEmptyString(payload.data?.custom_data?.tier) ?? 'studio';
      const licenseId = crypto.randomUUID();

      // Secondary idempotency layer: UNIQUE constraint on transaction_id.
      const insertLicense = await db
        .prepare(
          `INSERT OR IGNORE INTO licenses (id, transaction_id, customer_email_hash, tier, status, created_at, revoked_at)
           VALUES (?, ?, ?, ?, 'active', ?, NULL)`
        )
        .bind(licenseId, transactionId, customerEmailHash, tier, receivedAt)
        .run();

      return jsonResponse(
        {
          ok: true,
          event_id: eventId,
          event_type: eventType,
          transaction_id: transactionId,
          license_created: (insertLicense.meta?.changes ?? 0) > 0,
        },
        200
      );
    }

    const revokeResult = await db
      .prepare(
        `UPDATE licenses SET status = 'revoked', revoked_at = ? WHERE transaction_id = ? AND status = 'active'`
      )
      .bind(receivedAt, transactionId)
      .run();

    return jsonResponse(
      {
        ok: true,
        event_id: eventId,
        event_type: eventType,
        transaction_id: transactionId,
        license_revoked: (revokeResult.meta?.changes ?? 0) > 0,
      },
      200
    );
  } catch (err) {
    await db
      .prepare(`UPDATE webhook_events SET status = 'failed' WHERE event_id = ?`)
      .bind(eventId)
      .run();
    throw err;
  }
}
