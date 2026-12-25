import { describe, expect, it } from 'vitest';
import {
  computeHmacSha256Hex,
  handlePaddleWebhookRequest,
  MAX_WEBHOOK_BODY_BYTES,
  parsePaddleSignatureHeader,
  sha256Hex,
  timingSafeEqualHex,
  verifyPaddleSignature,
  type D1LikeDatabase,
  type D1LikePreparedStatement,
  type D1LikeRunResult,
} from '../lib/paddleWebhook';

interface WebhookEventRow {
  event_id: string;
  event_type: string;
  transaction_id: string | null;
  status: 'processed' | 'ignored' | 'failed';
  payload_sha256: string;
  received_at: string;
}

interface LicenseRow {
  id: string;
  transaction_id: string;
  customer_email_hash: string;
  tier: string;
  status: 'active' | 'revoked';
  created_at: string;
  revoked_at: string | null;
}

/**
 * Minimal in-memory D1 mock enforcing PRIMARY KEY and UNIQUE constraints
 * for the statements executed by handlePaddleWebhookRequest.
 */
function createMockD1(): D1LikeDatabase & {
  webhookEvents: Map<string, WebhookEventRow>;
  licenses: Map<string, LicenseRow>;
} {
  const webhookEvents = new Map<string, WebhookEventRow>();
  const licenses = new Map<string, LicenseRow>();

  function prepare(sql: string): D1LikePreparedStatement {
    const normalized = sql.replace(/\s+/g, ' ').trim();
    let boundArgs: unknown[] = [];

    const statement: D1LikePreparedStatement = {
      bind(...values: unknown[]) {
        boundArgs = values;
        return statement;
      },
      async run(): Promise<D1LikeRunResult> {
        if (normalized.startsWith('INSERT OR IGNORE INTO webhook_events')) {
          const [event_id, event_type, transaction_id, status, payload_sha256, received_at] =
            boundArgs as [
              string,
              string,
              string | null,
              WebhookEventRow['status'],
              string,
              string,
            ];
          if (webhookEvents.has(event_id)) {
            return { success: true, meta: { changes: 0 } };
          }
          webhookEvents.set(event_id, {
            event_id,
            event_type,
            transaction_id,
            status,
            payload_sha256,
            received_at,
          });
          return { success: true, meta: { changes: 1 } };
        }

        if (normalized.startsWith("UPDATE webhook_events SET status = 'failed'")) {
          const [event_id] = boundArgs as [string];
          const existing = webhookEvents.get(event_id);
          if (!existing) return { success: true, meta: { changes: 0 } };
          existing.status = 'failed';
          return { success: true, meta: { changes: 1 } };
        }

        if (normalized.startsWith('INSERT OR IGNORE INTO licenses')) {
          const [id, transaction_id, customer_email_hash, tier, created_at] = boundArgs as [
            string,
            string,
            string,
            string,
            string,
          ];
          if (licenses.has(id)) {
            return { success: true, meta: { changes: 0 } };
          }
          for (const row of licenses.values()) {
            if (row.transaction_id === transaction_id) {
              return { success: true, meta: { changes: 0 } };
            }
          }
          licenses.set(id, {
            id,
            transaction_id,
            customer_email_hash,
            tier,
            status: 'active',
            created_at,
            revoked_at: null,
          });
          return { success: true, meta: { changes: 1 } };
        }

        if (
          normalized.startsWith("UPDATE licenses SET status = 'revoked', revoked_at = ?")
        ) {
          const [revoked_at, transaction_id] = boundArgs as [string, string];
          let changes = 0;
          for (const row of licenses.values()) {
            if (row.transaction_id === transaction_id && row.status === 'active') {
              row.status = 'revoked';
              row.revoked_at = revoked_at;
              changes += 1;
            }
          }
          return { success: true, meta: { changes } };
        }

        throw new Error(`Unsupported mock SQL: ${normalized}`);
      },
      async first<T = Record<string, unknown>>(): Promise<T | null> {
        throw new Error(`Unsupported mock first() SQL: ${normalized}`);
      },
    };

    return statement;
  }

  return { prepare, webhookEvents, licenses };
}

const TEST_SECRET = 'pdl_ntfset_test_secret_12345';
const FIXED_NOW = 1_766_630_000;

async function signWebhookRequest(
  payload: unknown,
  options?: {
    secret?: string;
    ts?: number;
    extraSignatures?: string[];
    rawBodyOverride?: string;
    omitSignature?: boolean;
  }
): Promise<{ request: Request; rawBody: string; signatureHeader: string }> {
  const rawBody = options?.rawBodyOverride ?? JSON.stringify(payload);
  const ts = options?.ts ?? FIXED_NOW;
  const secret = options?.secret ?? TEST_SECRET;
  const sig = await computeHmacSha256Hex(secret, `${ts}:${rawBody}`);
  const parts = [`ts=${ts}`, ...(options?.extraSignatures ?? []).map((h) => `h1=${h}`), `h1=${sig}`];
  const signatureHeader = parts.join(';');

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (!options?.omitSignature) {
    headers['Paddle-Signature'] = signatureHeader;
  }

  return {
    request: new Request('https://folio-card.pages.dev/api/webhooks/paddle', {
      method: 'POST',
      headers,
      body: rawBody,
    }),
    rawBody,
    signatureHeader,
  };
}

describe('Paddle signature parsing & constant-time verification', () => {
  it('parses single and multi-h1 Paddle-Signature headers and rejects malformed values', () => {
    expect(parsePaddleSignatureHeader('ts=1700000000;h1=AABBCCDD')).toEqual({
      ts: 1700000000,
      h1: ['aabbccdd'],
    });
    expect(parsePaddleSignatureHeader('ts=1700000000;h1=0011;h1=2233;')).toEqual({
      ts: 1700000000,
      h1: ['0011', '2233'],
    });

    const malformed = [
      '',
      'garbage',
      'h1=aabbccdd',
      'ts=1700000000',
      'ts=abc;h1=aabbccdd',
      'ts=1700000000;ts=1700000001;h1=aabbccdd',
      'ts=1700000000;h1=zzz',
      'ts=1700000000;h1=abc',
      'ts=-5;h1=aabbccdd',
      'ts=1700000000;h1=',
    ];
    for (const header of malformed) {
      expect(parsePaddleSignatureHeader(header), `expected null for "${header}"`).toBeNull();
    }
  });

  it('compares hex signatures in constant time over decoded bytes', () => {
    expect(timingSafeEqualHex('deadbeef', 'deadbeef')).toBe(true);
    expect(timingSafeEqualHex('DEADBEEF', 'deadbeef')).toBe(true);
    expect(timingSafeEqualHex('deadbeef', 'deadbeee')).toBe(false);
    expect(timingSafeEqualHex('0eadbeef', 'deadbeef')).toBe(false);
    expect(timingSafeEqualHex('dead', 'deadbeef')).toBe(false);
    expect(timingSafeEqualHex('', '')).toBe(false);
    expect(timingSafeEqualHex('zz', 'zz')).toBe(false);
  });

  it('verifies HMAC-SHA256 signatures, supports key rotation, and enforces replay window', async () => {
    const rawBody = '{"event_id":"evt_1","event_type":"transaction.completed"}';
    const validSig = await computeHmacSha256Hex(TEST_SECRET, `${FIXED_NOW}:${rawBody}`);
    const oldKeySig = await computeHmacSha256Hex('old_secret', `${FIXED_NOW}:${rawBody}`);

    // Valid single signature
    expect(
      await verifyPaddleSignature({
        rawBody,
        signatureHeader: `ts=${FIXED_NOW};h1=${validSig}`,
        secret: TEST_SECRET,
        nowSeconds: FIXED_NOW,
      })
    ).toEqual({ ok: true, timestamp: FIXED_NOW });

    // Key rotation: first h1 fails, second h1 matches
    expect(
      await verifyPaddleSignature({
        rawBody,
        signatureHeader: `ts=${FIXED_NOW};h1=${oldKeySig};h1=${validSig}`,
        secret: TEST_SECRET,
        nowSeconds: FIXED_NOW,
      })
    ).toEqual({ ok: true, timestamp: FIXED_NOW });

    // Missing / malformed headers
    expect(
      await verifyPaddleSignature({
        rawBody,
        signatureHeader: null,
        secret: TEST_SECRET,
        nowSeconds: FIXED_NOW,
      })
    ).toEqual({ ok: false, reason: 'missing_header' });

    expect(
      await verifyPaddleSignature({
        rawBody,
        signatureHeader: 'not-a-header',
        secret: TEST_SECRET,
        nowSeconds: FIXED_NOW,
      })
    ).toEqual({ ok: false, reason: 'malformed_header' });

    // Replay tolerance boundary (±300s allowed, ±301s rejected)
    const boundaryTs = FIXED_NOW - 300;
    const boundarySig = await computeHmacSha256Hex(TEST_SECRET, `${boundaryTs}:${rawBody}`);
    expect(
      await verifyPaddleSignature({
        rawBody,
        signatureHeader: `ts=${boundaryTs};h1=${boundarySig}`,
        secret: TEST_SECRET,
        nowSeconds: FIXED_NOW,
      })
    ).toEqual({ ok: true, timestamp: boundaryTs });

    const staleTs = FIXED_NOW - 301;
    const staleSig = await computeHmacSha256Hex(TEST_SECRET, `${staleTs}:${rawBody}`);
    expect(
      await verifyPaddleSignature({
        rawBody,
        signatureHeader: `ts=${staleTs};h1=${staleSig}`,
        secret: TEST_SECRET,
        nowSeconds: FIXED_NOW,
      })
    ).toEqual({ ok: false, reason: 'timestamp_out_of_range' });

    const futureTs = FIXED_NOW + 301;
    const futureSig = await computeHmacSha256Hex(TEST_SECRET, `${futureTs}:${rawBody}`);
    expect(
      await verifyPaddleSignature({
        rawBody,
        signatureHeader: `ts=${futureTs};h1=${futureSig}`,
        secret: TEST_SECRET,
        nowSeconds: FIXED_NOW,
      })
    ).toEqual({ ok: false, reason: 'timestamp_out_of_range' });

    // Wrong secret and tampered body
    expect(
      await verifyPaddleSignature({
        rawBody,
        signatureHeader: `ts=${FIXED_NOW};h1=${validSig}`,
        secret: 'wrong_secret',
        nowSeconds: FIXED_NOW,
      })
    ).toEqual({ ok: false, reason: 'invalid_signature' });

    expect(
      await verifyPaddleSignature({
        rawBody: `${rawBody} `,
        signatureHeader: `ts=${FIXED_NOW};h1=${validSig}`,
        secret: TEST_SECRET,
        nowSeconds: FIXED_NOW,
      })
    ).toEqual({ ok: false, reason: 'invalid_signature' });
  });
});

describe('handlePaddleWebhookRequest', () => {
  it('returns 405 for non-POST methods and fails closed with 503 when unconfigured', async () => {
    const db = createMockD1();
    const getRes = await handlePaddleWebhookRequest(
      new Request('https://folio-card.pages.dev/api/webhooks/paddle', { method: 'GET' }),
      { PADDLE_WEBHOOK_SECRET: TEST_SECRET, DB: db }
    );
    expect(getRes.status).toBe(405);
    expect(getRes.headers.get('allow')).toBe('POST');

    const noSecretRes = await handlePaddleWebhookRequest(
      new Request('https://folio-card.pages.dev/api/webhooks/paddle', { method: 'POST' }),
      { DB: db }
    );
    expect(noSecretRes.status).toBe(503);

    const blankSecretRes = await handlePaddleWebhookRequest(
      new Request('https://folio-card.pages.dev/api/webhooks/paddle', { method: 'POST' }),
      { PADDLE_WEBHOOK_SECRET: '   ', DB: db }
    );
    expect(blankSecretRes.status).toBe(503);

    const noDbRes = await handlePaddleWebhookRequest(
      new Request('https://folio-card.pages.dev/api/webhooks/paddle', { method: 'POST' }),
      { PADDLE_WEBHOOK_SECRET: TEST_SECRET }
    );
    expect(noDbRes.status).toBe(503);
  });

  it('rejects oversized bodies (413), bad signatures (401), replays (401), and invalid JSON (400)', async () => {
    const db = createMockD1();
    const env = { PADDLE_WEBHOOK_SECRET: TEST_SECRET, DB: db };

    // Oversized body > 256 KB
    const oversizedBody = 'x'.repeat(MAX_WEBHOOK_BODY_BYTES + 1);
    const oversizedRes = await handlePaddleWebhookRequest(
      new Request('https://folio-card.pages.dev/api/webhooks/paddle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: oversizedBody,
      }),
      env,
      { nowSeconds: FIXED_NOW }
    );
    expect(oversizedRes.status).toBe(413);

    // Tampered body
    const { signatureHeader } = await signWebhookRequest({
      event_id: 'evt_tamper',
      event_type: 'transaction.completed',
    });
    const tamperedRes = await handlePaddleWebhookRequest(
      new Request('https://folio-card.pages.dev/api/webhooks/paddle', {
        method: 'POST',
        headers: { 'Paddle-Signature': signatureHeader },
        body: JSON.stringify({ event_id: 'evt_tamper_modified', event_type: 'transaction.completed' }),
      }),
      env,
      { nowSeconds: FIXED_NOW }
    );
    expect(tamperedRes.status).toBe(401);

    // Wrong secret
    const wrongSecret = await signWebhookRequest(
      { event_id: 'evt_wrong', event_type: 'transaction.completed' },
      { secret: 'other_secret' }
    );
    const wrongSecretRes = await handlePaddleWebhookRequest(wrongSecret.request, env, {
      nowSeconds: FIXED_NOW,
    });
    expect(wrongSecretRes.status).toBe(401);

    // Replay attack (older than 300s)
    const stale = await signWebhookRequest(
      { event_id: 'evt_old', event_type: 'transaction.completed' },
      { ts: FIXED_NOW - 301 }
    );
    const staleRes = await handlePaddleWebhookRequest(stale.request, env, {
      nowSeconds: FIXED_NOW,
    });
    expect(staleRes.status).toBe(401);

    // Invalid JSON with valid signature
    const badJson = await signWebhookRequest(null, { rawBodyOverride: '{not json' });
    const badJsonRes = await handlePaddleWebhookRequest(badJson.request, env, {
      nowSeconds: FIXED_NOW,
    });
    expect(badJsonRes.status).toBe(400);

    // Missing event_id / event_type
    const missingFields = await signWebhookRequest({ event_type: 'transaction.completed' });
    const missingFieldsRes = await handlePaddleWebhookRequest(missingFields.request, env, {
      nowSeconds: FIXED_NOW,
    });
    expect(missingFieldsRes.status).toBe(400);

    expect(db.webhookEvents.size).toBe(0);
    expect(db.licenses.size).toBe(0);
  });

  it('fulfills transaction.completed idempotently and stores only hashed customer email', async () => {
    const db = createMockD1();
    const env = { PADDLE_WEBHOOK_SECRET: TEST_SECRET, DB: db };
    const rawEmail = '  Reader@Example.COM ';
    const expectedEmailHash = await sha256Hex('reader@example.com');

    const payload = {
      event_id: 'evt_tx_100',
      event_type: 'transaction.completed',
      data: {
        id: 'txn_100',
        customer: { email: rawEmail },
      },
    };

    const first = await signWebhookRequest(payload, { extraSignatures: ['deadbeef'.repeat(8)] });
    const firstRes = await handlePaddleWebhookRequest(first.request, env, {
      nowSeconds: FIXED_NOW,
    });
    expect(firstRes.status).toBe(200);
    expect(await firstRes.json()).toEqual({
      ok: true,
      event_id: 'evt_tx_100',
      event_type: 'transaction.completed',
      transaction_id: 'txn_100',
      license_created: true,
    });

    expect(db.webhookEvents.size).toBe(1);
    const savedEvent = db.webhookEvents.get('evt_tx_100')!;
    expect(savedEvent.status).toBe('processed');
    expect(savedEvent.payload_sha256).toBe(await sha256Hex(first.rawBody));

    expect(db.licenses.size).toBe(1);
    const license = Array.from(db.licenses.values())[0];
    expect(license.transaction_id).toBe('txn_100');
    expect(license.customer_email_hash).toBe(expectedEmailHash);
    expect(license.tier).toBe('studio');
    expect(license.status).toBe('active');
    expect(license.revoked_at).toBeNull();

    // Ensure raw PII email is never stored anywhere in DB tables
    const serializedDb = JSON.stringify({
      events: Array.from(db.webhookEvents.values()),
      licenses: Array.from(db.licenses.values()),
    }).toLowerCase();
    expect(serializedDb).not.toContain('reader@example.com');

    // Exact duplicate webhook delivery returns duplicate: true and creates no extra license
    const duplicate = await signWebhookRequest(payload);
    const dupRes = await handlePaddleWebhookRequest(duplicate.request, env, {
      nowSeconds: FIXED_NOW,
    });
    expect(dupRes.status).toBe(200);
    expect(await dupRes.json()).toEqual({ ok: true, duplicate: true });
    expect(db.licenses.size).toBe(1);
    expect(db.webhookEvents.size).toBe(1);

    // Distinct event_id for the same transaction_id hits secondary UNIQUE constraint
    const secondEvent = await signWebhookRequest({ ...payload, event_id: 'evt_tx_100_retry' });
    const secondRes = await handlePaddleWebhookRequest(secondEvent.request, env, {
      nowSeconds: FIXED_NOW,
    });
    expect(secondRes.status).toBe(200);
    expect(await secondRes.json()).toEqual({
      ok: true,
      event_id: 'evt_tx_100_retry',
      event_type: 'transaction.completed',
      transaction_id: 'txn_100',
      license_created: false,
    });
    expect(db.licenses.size).toBe(1);
  });

  it('revokes active licenses on refund/chargeback and marks unrelated events ignored', async () => {
    const db = createMockD1();
    const env = { PADDLE_WEBHOOK_SECRET: TEST_SECRET, DB: db };

    // Create active license for txn_200
    const complete = await signWebhookRequest({
      event_id: 'evt_complete_200',
      event_type: 'transaction.completed',
      data: { id: 'txn_200', customer: { email: 'buyer@example.com' } },
    });
    await handlePaddleWebhookRequest(complete.request, env, { nowSeconds: FIXED_NOW });

    // Refund via transaction.refunded
    const refund = await signWebhookRequest({
      event_id: 'evt_refund_200',
      event_type: 'transaction.refunded',
      data: { id: 'txn_200' },
    });
    const refundRes = await handlePaddleWebhookRequest(refund.request, env, {
      nowSeconds: FIXED_NOW + 60,
    });
    expect(refundRes.status).toBe(200);
    expect(await refundRes.json()).toEqual({
      ok: true,
      event_id: 'evt_refund_200',
      event_type: 'transaction.refunded',
      transaction_id: 'txn_200',
      license_revoked: true,
    });

    const revoked = Array.from(db.licenses.values())[0];
    expect(revoked.status).toBe('revoked');
    expect(revoked.revoked_at).toBe(new Date((FIXED_NOW + 60) * 1000).toISOString());

    // Create active license for txn_300 and revoke via adjustment.created chargeback
    const complete300 = await signWebhookRequest({
      event_id: 'evt_complete_300',
      event_type: 'transaction.completed',
      data: { id: 'txn_300', customer: { email: 'second@example.com' } },
    });
    await handlePaddleWebhookRequest(complete300.request, env, { nowSeconds: FIXED_NOW });

    const chargeback = await signWebhookRequest({
      event_id: 'evt_adj_300',
      event_type: 'adjustment.created',
      data: { id: 'adj_300', transaction_id: 'txn_300', action: 'chargeback' },
    });
    const chargebackRes = await handlePaddleWebhookRequest(chargeback.request, env, {
      nowSeconds: FIXED_NOW + 120,
    });
    expect(chargebackRes.status).toBe(200);
    expect(await chargebackRes.json()).toEqual({
      ok: true,
      event_id: 'evt_adj_300',
      event_type: 'adjustment.created',
      transaction_id: 'txn_300',
      license_revoked: true,
    });

    // Non-revocation adjustment is recorded as ignored
    const credit = await signWebhookRequest({
      event_id: 'evt_adj_credit',
      event_type: 'adjustment.created',
      data: { id: 'adj_301', transaction_id: 'txn_300', action: 'credit' },
    });
    const creditRes = await handlePaddleWebhookRequest(credit.request, env, {
      nowSeconds: FIXED_NOW + 130,
    });
    expect(creditRes.status).toBe(200);
    expect(await creditRes.json()).toEqual({
      ok: true,
      ignored: true,
      event_id: 'evt_adj_credit',
      event_type: 'adjustment.created',
    });
    expect(db.webhookEvents.get('evt_adj_credit')?.status).toBe('ignored');

    // Missing transaction_id on transaction.completed marks event failed and returns 400
    const missingTx = await signWebhookRequest({
      event_id: 'evt_missing_tx',
      event_type: 'transaction.completed',
      data: { customer: { email: 'oops@example.com' } },
    });
    const missingTxRes = await handlePaddleWebhookRequest(missingTx.request, env, {
      nowSeconds: FIXED_NOW + 140,
    });
    expect(missingTxRes.status).toBe(400);
    expect(db.webhookEvents.get('evt_missing_tx')?.status).toBe('failed');
  });
});
