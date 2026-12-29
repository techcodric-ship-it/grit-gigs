-- Grit&Gigs — WhatsApp opt-in consent on users.
-- Existing users default to NOT opted in (false, no timestamp):
-- a phone number on file is not WhatsApp marketing consent.
-- Idempotent; safe to re-run. Also applied at server startup (src/index.ts).

ALTER TABLE users ADD COLUMN IF NOT EXISTS whatsapp_opt_in BOOLEAN DEFAULT FALSE NOT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS whatsapp_opt_in_at TIMESTAMPTZ;
