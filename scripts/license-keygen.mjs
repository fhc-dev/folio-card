#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID, webcrypto } from 'node:crypto';

const subtle = webcrypto.subtle;

function toBase64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function runInit() {
  const pair = await subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );

  const privateJwk = await subtle.exportKey('jwk', pair.privateKey);
  const publicJwk = await subtle.exportKey('jwk', pair.publicKey);

  const privatePath = resolve(process.cwd(), 'license-private.jwk');
  const publicPath = resolve(process.cwd(), 'license-public.jwk');

  await writeFile(privatePath, JSON.stringify(privateJwk, null, 2) + '\n', { mode: 0o600 });
  await writeFile(publicPath, JSON.stringify(publicJwk, null, 2) + '\n', { mode: 0o644 });

  console.log('Wrote license-private.jwk (keep secret, never commit) and license-public.jwk.');
  console.log('Public JWK (paste into LICENSE_PUBLIC_KEY_JWK in src/lib/license.ts):');
  console.log(JSON.stringify(publicJwk, null, 2));
}

async function runIssue(args) {
  const privateIdx = args.indexOf('--private');
  const privateArg = privateIdx >= 0 ? args[privateIdx + 1] : null;
  if (!privateArg) {
    console.error('Usage: node scripts/license-keygen.mjs issue --private license-private.jwk');
    process.exit(1);
  }

  const privateJwkRaw = await readFile(resolve(process.cwd(), privateArg), 'utf8');
  const privateJwk = JSON.parse(privateJwkRaw);

  const privateKey = await subtle.importKey(
    'jwk',
    privateJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );

  const payload = {
    v: 1,
    id: randomUUID(),
    plan: 'studio',
    iat: new Date().toISOString().slice(0, 10),
  };

  const payloadB64Url = toBase64Url(JSON.stringify(payload));
  const signingInput = new TextEncoder().encode(`FOLIO-1.${payloadB64Url}`);
  const signature = await subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privateKey,
    signingInput
  );
  const sigB64Url = toBase64Url(new Uint8Array(signature));

  console.log(`FOLIO-1.${payloadB64Url}.${sigB64Url}`);
}

const [command, ...rest] = process.argv.slice(2);

if (command === 'init') {
  await runInit();
} else if (command === 'issue') {
  await runIssue(rest);
} else {
  console.error('Usage:');
  console.error('  node scripts/license-keygen.mjs init');
  console.error('  node scripts/license-keygen.mjs issue --private license-private.jwk');
  process.exit(1);
}
