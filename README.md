# folio-card
Turn Substack essays and writing into editorial visual quote &amp; list cards for Notes, X, and LinkedIn.

## Issuing license keys

Studio license keys are verified offline in the browser with ECDSA P-256 / SHA-256 (WebCrypto). No server or database is required.

1. Generate a key pair once (outside git history):

   ```bash
   node scripts/license-keygen.mjs init
   ```

   This writes `license-private.jwk` (gitignored — back it up safely and never commit it) and `license-public.jwk`, and prints the public JWK.

2. Paste the printed public JWK into `LICENSE_PUBLIC_KEY_JWK` in `src/lib/license.ts`, and set `PURCHASE_URL` once checkout is live.

3. Issue a Studio license key:

   ```bash
   node scripts/license-keygen.mjs issue --private license-private.jwk
   ```

   This prints one key in the format `FOLIO-1.<payload>.<signature>`.

