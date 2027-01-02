-- Up Migration
-- One CSV download of selected contacts. The app records which contact versions
-- were selected and starts the export function, which writes the file to object
-- storage at storage_key. The browser polls this row until it is completed.

CREATE TABLE universe.contact_export_job (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	org_id uuid NOT NULL REFERENCES auth.organization(id) ON DELETE CASCADE,
	status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed')),
	-- Contact version ids in the order they are written, so the file matches what was selected
	-- even if a contact is edited or deleted before the function runs.
	contact_version_ids uuid[] NOT NULL,
	storage_key text,
	-- A message safe to show a user. Never row values.
	error text,
	created_by uuid REFERENCES auth.user(id) ON DELETE SET NULL,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	finished_at timestamptz,
	CONSTRAINT contact_export_job_completed_has_file
		CHECK (status <> 'completed' OR storage_key IS NOT NULL)
);

CREATE INDEX contact_export_job_org_idx
	ON universe.contact_export_job (org_id, created_at DESC);

ALTER TABLE universe.contact_export_job ENABLE ROW LEVEL SECURITY;

ALTER TABLE universe.contact_export_job FORCE ROW LEVEL SECURITY;

CREATE POLICY org_isolation ON universe.contact_export_job
	USING (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
	WITH CHECK (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid);

-- Down Migration

DROP TABLE universe.contact_export_job;
