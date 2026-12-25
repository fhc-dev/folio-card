-- D1 migration for Paddle webhook idempotency & license fulfillment.
-- Stores SHA-256 hashes of normalized customer emails instead of raw PII.

CREATE TABLE IF NOT EXISTS webhook_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  transaction_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('processed', 'ignored', 'failed')),
  payload_sha256 TEXT NOT NULL,
  received_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_transaction_id
  ON webhook_events (transaction_id);

CREATE TABLE IF NOT EXISTS licenses (
  id TEXT PRIMARY KEY,
  transaction_id TEXT UNIQUE NOT NULL,
  customer_email_hash TEXT NOT NULL,
  tier TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'revoked')),
  created_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_licenses_status
  ON licenses (status);
