-- Up Migration
-- How a contact import treats rows that match a contact it already has. match_fields holds
-- 'contact_id', 'address' and schema field ids; empty means no checking. on_duplicate says
-- whether a match is left alone or updated from the row.

ALTER TABLE universe.contact_import_job
	ADD COLUMN match_fields text[] NOT NULL DEFAULT '{}',
	ADD COLUMN on_duplicate text NOT NULL DEFAULT 'skip' CHECK (on_duplicate IN ('skip', 'update')),
	-- Duplicate rows that changed nothing, and rows that changed a contact.
	ADD COLUMN rows_duplicate bigint NOT NULL DEFAULT 0 CHECK (rows_duplicate >= 0),
	ADD COLUMN rows_updated bigint NOT NULL DEFAULT 0 CHECK (rows_updated >= 0);

-- Down Migration

ALTER TABLE universe.contact_import_job
	DROP COLUMN rows_updated,
	DROP COLUMN rows_duplicate,
	DROP COLUMN on_duplicate,
	DROP COLUMN match_fields;
