-- Up Migration
-- Assigning roles is its own action, role:assign, saved with the "Manage Roles"
-- switch. Roles that already have that switch on get it too.

-- One org at a time so RLS sees each org's own rows.
DO $grant$
DECLARE
	org record;
	previous text := current_setting('app.current_org_id', true);
BEGIN
	FOR org IN SELECT id FROM auth.organization LOOP
		PERFORM set_config('app.current_org_id', org.id::text, true);
		UPDATE public.abac_grant SET actions = array_append(actions, 'role:assign')
		WHERE organization_id = org.id AND resource_type = 'role' AND resource_id IS NULL
		  AND actions @> ARRAY['role:create', 'role:read', 'role:update', 'role:delete']
		  AND NOT actions @> ARRAY['role:assign'];
	END LOOP;
	PERFORM set_config('app.current_org_id', COALESCE(previous, ''), true);
END;
$grant$;

-- Down Migration

DO $grant$
DECLARE
	org record;
	previous text := current_setting('app.current_org_id', true);
BEGIN
	FOR org IN SELECT id FROM auth.organization LOOP
		PERFORM set_config('app.current_org_id', org.id::text, true);
		UPDATE public.abac_grant SET actions = array_remove(actions, 'role:assign')
		WHERE organization_id = org.id AND resource_type = 'role';
	END LOOP;
	PERFORM set_config('app.current_org_id', COALESCE(previous, ''), true);
END;
$grant$;
