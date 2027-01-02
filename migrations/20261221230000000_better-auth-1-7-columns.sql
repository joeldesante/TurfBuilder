-- Up Migration

-- Columns better-auth 1.7 expects that the 1.7.31 upgrade (TB-5) did not add.
-- Without them every auth request fails its schema check with SCHEMA_MISMATCH.
-- Timestamped before the ABAC migration (20261222120000000) so that one still
-- runs after this one once it merges.

-- Two-factor lockout after repeated wrong codes.
ALTER TABLE auth.two_factor ADD COLUMN failed_verification_count INTEGER DEFAULT 0;
ALTER TABLE auth.two_factor ADD COLUMN locked_until TIMESTAMP;

-- auth.ts always mapped invitation.expiresAt to expires_at, but the column was
-- never created. Existing invitations get now(), so they count as expired.
ALTER TABLE auth.invitation ADD COLUMN expires_at TIMESTAMP NOT NULL DEFAULT now();

-- Down Migration

ALTER TABLE auth.invitation DROP COLUMN expires_at;
ALTER TABLE auth.two_factor DROP COLUMN locked_until;
ALTER TABLE auth.two_factor DROP COLUMN failed_verification_count;
