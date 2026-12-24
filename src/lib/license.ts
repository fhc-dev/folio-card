/**
 * Offline client-side Studio license verification (ECDSA P-256 / SHA-256 via WebCrypto).
 *
 * Note: Client-side license checks can be bypassed by anyone inspecting or editing
 * the bundle. That trade-off is intentionally accepted for a one-time license at
 * this price so Folio Card keeps zero backend cost, no accounts, and full privacy.
 */

export const LICENSE_STORAGE_KEY = 'folio-card:license';

/**
 * Owner generates the real ECDSA P-256 key pair before launch with:
 *   node scripts/license-keygen.mjs init
 * Paste the printed public JWK here. Never commit `license-private.jwk`.
 */
export const LICENSE_PUBLIC_KEY_JWK: JsonWebKey | null = {
  key_ops: ['verify'],
  ext: true,
  kty: 'EC',
  x: 'YZH205_5VOd9FbDsleTM64QXkBRV1JmU3VOPH-2EzrM',
  y: 'NGO0N51P-YTyqlbiGAivF99fCr36BAIV9pXNsqAgVYw',
  crv: 'P-256',
};

/**
 * Set to the hosted checkout URL when licenses open for purchase.
 * Leave null to show "Licenses open soon" across the landing page and unlock dialog.
 */
export const PURCHASE_URL: string | null = null;

export interface LicensePayload {
  v: 1;
  id: string;
  plan: 'studio';
  iat: string;
}

export type VerifyLicenseResult =
  | { valid: true; payload: LicensePayload }
  | { valid: false; reason: 'unavailable' | 'invalid' };

const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> | null {
  if (!input || !BASE64URL_RE.test(input)) return null;
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  if (padLen === 3) return null;
  try {
    const binary = atob(padded + '='.repeat(padLen));
    const buf = new ArrayBuffer(binary.length);
    const bytes = new Uint8Array(buf);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function isValidPayload(raw: unknown): raw is LicensePayload {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  return (
    obj.v === 1 &&
    obj.plan === 'studio' &&
    typeof obj.id === 'string' &&
    obj.id.trim().length > 0 &&
    typeof obj.iat === 'string' &&
    DATE_RE.test(obj.iat)
  );
}

export async function verifyLicenseKey(
  rawKey: string,
  publicKeyJwk: JsonWebKey | null = LICENSE_PUBLIC_KEY_JWK
): Promise<VerifyLicenseResult> {
  if (!publicKeyJwk) {
    return { valid: false, reason: 'unavailable' };
  }

  const trimmed = rawKey.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 3 || parts[0] !== 'FOLIO-1') {
    return { valid: false, reason: 'invalid' };
  }

  const [, payloadB64Url, sigB64Url] = parts;
  const payloadBytes = base64UrlToBytes(payloadB64Url);
  const sigBytes = base64UrlToBytes(sigB64Url);
  if (!payloadBytes || !sigBytes || sigBytes.byteLength !== 64) {
    return { valid: false, reason: 'invalid' };
  }

  let parsedPayload: unknown;
  try {
    const jsonText = new TextDecoder().decode(payloadBytes);
    parsedPayload = JSON.parse(jsonText);
  } catch {
    return { valid: false, reason: 'invalid' };
  }

  if (!isValidPayload(parsedPayload)) {
    return { valid: false, reason: 'invalid' };
  }

  try {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) return { valid: false, reason: 'invalid' };
    const key = await subtle.importKey(
      'jwk',
      publicKeyJwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
    const signingInput = new TextEncoder().encode(`FOLIO-1.${payloadB64Url}`);
    const ok = await subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      sigBytes,
      signingInput
    );
    if (!ok) {
      return { valid: false, reason: 'invalid' };
    }
    return { valid: true, payload: parsedPayload };
  } catch {
    return { valid: false, reason: 'invalid' };
  }
}

function getSafeStorage(explicit?: Storage): Storage | null {
  if (explicit) return explicit;
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadStoredLicenseKey(storage?: Storage): string | null {
  const store = getSafeStorage(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(LICENSE_STORAGE_KEY);
    return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function saveStoredLicenseKey(key: string, storage?: Storage): boolean {
  const store = getSafeStorage(storage);
  if (!store) return false;
  try {
    store.setItem(LICENSE_STORAGE_KEY, key.trim());
    return true;
  } catch {
    return false;
  }
}

export function clearStoredLicenseKey(storage?: Storage): boolean {
  const store = getSafeStorage(storage);
  if (!store) return false;
  try {
    store.removeItem(LICENSE_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * Dev-only Studio toggle via `?studio=1`. Vite statically replaces `import.meta.env.DEV`
 * with `false` during production builds, removing this branch from `dist/`.
 */
export function isDevStudioOverrideEnabled(): boolean {
  if (!import.meta.env.DEV) return false;
  try {
    return new URLSearchParams(window.location.search).get('studio') === '1';
  } catch {
    return false;
  }
}
