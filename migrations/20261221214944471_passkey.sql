-- Up Migration

-- Passkeys (WebAuthn) for better-auth's passkey plugin. One row per credential. A passkey belongs
-- to the host it was created on, so a user who signs in from two hosts has one passkey for each.
CREATE TABLE auth.passkey (
	id            UUID PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	name          TEXT,
	public_key    TEXT NOT NULL,
	user_id       UUID NOT NULL REFERENCES auth.user(id) ON DELETE CASCADE ON UPDATE CASCADE,
	credential_id TEXT NOT NULL,
	counter       INTEGER NOT NULL,
	device_type   TEXT NOT NULL,
	backed_up     BOOLEAN NOT NULL,
	transports    TEXT,
	created_at    TIMESTAMP DEFAULT now(),
	aaguid        TEXT
);

CREATE INDEX passkey_user_id_idx ON auth.passkey (user_id);
CREATE UNIQUE INDEX passkey_credential_id_idx ON auth.passkey (credential_id);

-- Down Migration
