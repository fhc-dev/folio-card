# Folio Card

Turn Substack essays, Notes, and web articles into editorial quote and list cards for Substack Notes, X, and LinkedIn—without rewriting the author's words.

**Live demo:** [https://folio-card.pages.dev](https://folio-card.pages.dev)

Folio Card runs as a zero-backend-cost React/Vite app deployed on Cloudflare Pages with two Pages Functions (`/api/import` and `/api/webhooks/paddle`), a D1 migration for idempotent webhook fulfillment, and offline ECDSA P-256 license verification in the browser. Live Paddle checkout is currently paused for portfolio preview; the default build enables a session-only **Studio Preview** (`VITE_CHECKOUT_MODE=demo`) without writing fake license keys.

## Architecture

```mermaid
flowchart LR
  subgraph Client["Browser (React + Vite + TypeScript)"]
    UI["Landing (/) & Studio (/app)"]
    Canvas["Editorial Card Canvas<br/>1:1 · 4:5 · 16:9 @ 2x PNG"]
    License["Offline License Verifier<br/>Web Crypto ECDSA P-256 / SHA-256"]
    Preview["Portfolio Preview<br/>sessionStorage (default demo mode)"]
  end

  subgraph Edge["Cloudflare Pages Functions"]
    Import["GET /api/import<br/>URL & Image Proxy"]
    Webhook["POST /api/webhooks/paddle<br/>HMAC-SHA256 + Replay Guard"]
  end

  subgraph Storage["Cloudflare D1 (SQLite)"]
    Events[("webhook_events<br/>event_id PK · payload_sha256")]
    Licenses[("licenses<br/>transaction_id UNIQUE · email_hash")]
  end

  Paddle["Paddle Webhooks"] -->|"Paddle-Signature"| Webhook
  UI -->|"Article URL / cover image"| Import
  Import -->|"CORS-safe raster image"| Canvas
  UI --> License
  UI --> Preview
  Webhook -->|"INSERT OR IGNORE"| Events
  Webhook -->|"Fulfill / Revoke"| Licenses
```

## Security & Backend Engineering

- **SSRF-hardened URL & image proxy** (`src/lib/importer.ts`, `functions/api/import.ts`)
  - Manual redirect handling (`redirect: 'manual'`, max 5 hops) that resolves every `Location` header and re-runs `validatePublicUrl()` before each fetch.
  - Strict hostname validation: trailing-dot stripping, `.internal` and `metadata.google.internal` blocking, IPv4-mapped IPv6 (`::ffff:...`, dotted-quad and hex) blocking, proper IPv6 ULA/link-local regex checks (avoiding false positives on domains like `fcbarcelona.com` or `fdic.gov`), credential rejection, and HTTP/HTTPS port restriction (`80`/`443`).
  - Image proxy enforces a raster MIME allowlist (`jpeg`, `png`, `webp`, `gif`, `avif`), rejects `image/svg+xml` with HTTP `415`, and returns `X-Content-Type-Options: nosniff` and `Content-Security-Policy: sandbox`.
  - Streaming response byte caps (`2 MB` for HTML/JSON/RSS, `10 MB` for images) with up-front `Content-Length` checks and immediate stream cancellation on overflow (`413`).
  - Method restriction (`GET`/`OPTIONS` only, `405` + `Allow`), origin-scoped CORS with `Vary: Origin` (no wildcard `*`), and an in-memory sliding-window per-IP rate limiter (`30 req / 60s`, `429` + `Retry-After`).

- **Paddle webhook verification & idempotent D1 fulfillment** (`src/lib/paddleWebhook.ts`, `functions/api/webhooks/paddle.ts`, `migrations/0001_webhook_fulfillment.sql`)
  - Web Crypto HMAC-SHA256 verification over `${ts}:${rawBody}` with multi-`h1` key-rotation support, constant-time byte comparison (`timingSafeEqualHex`), and ±300s timestamp replay protection.
  - Dual-layer idempotency in Cloudflare D1: atomic `INSERT OR IGNORE` on `webhook_events.event_id` (returning `200 { duplicate: true }` on replays) and a `UNIQUE` constraint on `licenses.transaction_id`.
  - Stores SHA-256 hashes of normalized customer emails (`customer_email_hash`) instead of raw PII, revokes active licenses on `transaction.refunded` and `adjustment.created` (`refund`/`chargeback`), and caps raw request payloads at 256 KB (`413`).
  - Fails closed with HTTP `503` when `PADDLE_WEBHOOK_SECRET` or the `DB` binding is unconfigured.

- **Offline cryptographic licensing & HTTP security headers** (`src/lib/license.ts`, `public/_headers`)
  - Browser-side ECDSA P-256 / SHA-256 verification of `FOLIO-1.<payload>.<signature>` keys via Web Crypto—no account system or phone-home required.
  - Portfolio Demo Mode (`VITE_CHECKOUT_MODE=demo`, default) uses `sessionStorage` to preview Studio features without invoking paused live checkout or forging keys in `localStorage`. Set `VITE_CHECKOUT_MODE=paddle` to re-enable live Paddle overlay checkout.
  - `public/_headers` configures HSTS, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, and a Content Security Policy scoped to self-hosted fonts, canvas `data:`/`blob:` exports, and optional Paddle domains.

## Local Development

```bash
npm install
npm run dev
```

Vite serves the frontend and mounts `/api/import` using the same handler (`src/lib/importer.ts`) deployed to Cloudflare Pages Functions.

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_CHECKOUT_MODE` | `demo` | `demo` enables session-only Studio Preview; `paddle` enables live Paddle checkout |
| `PADDLE_WEBHOOK_SECRET` | unset | Cloudflare Pages secret for `POST /api/webhooks/paddle` (returns `503` if unset) |
| `DB` (D1 binding) | unset | Cloudflare D1 database binding documented in `wrangler.toml` |

## Testing & Build

```bash
npm run typecheck
npx tsc -p tsconfig.functions.json --noEmit
npm test
npm run build
```

## Issuing License Keys (Offline)

1. Generate an ECDSA P-256 key pair outside git history:

   ```bash
   node scripts/license-keygen.mjs init
   ```

   This writes `license-private.jwk` (gitignored—never commit it) and `license-public.jwk`.

2. Paste the public JWK into `LICENSE_PUBLIC_KEY_JWK` in `src/lib/license.ts`.

3. Issue a key:

   ```bash
   node scripts/license-keygen.mjs issue --private license-private.jwk
   ```

   Outputs a `FOLIO-1.<payload>.<signature>` token verifiable offline in the browser.
