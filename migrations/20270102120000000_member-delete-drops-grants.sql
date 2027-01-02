-- Up Migration
-- A member who leaves loses what was granted to them directly (turfs, buckets),
-- not only their roles. Before this the grants stayed behind, and someone removed
-- from an organization had them back as soon as they rejoined.

CREATE OR REPLACE FUNCTION abac_on_member_delete() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
	previous text := current_setting('app.current_org_id', true);
BEGIN
	PERFORM set_config('app.current_org_id', OLD.organization_id::text, true);

	DELETE FROM public.abac_role_member
	WHERE organization_id = OLD.organization_id AND user_id = OLD.user_id;

	DELETE FROM public.abac_grant
	WHERE organization_id = OLD.organization_id AND grantee_type = 'user' AND grantee_id = OLD.user_id;

	PERFORM set_config('app.current_org_id', COALESCE(previous, ''), true);
	RETURN OLD;
END;
$$;

-- Grants already left behind by people who are no longer members, one org at a
-- time so RLS sees each org's own rows.
DO $cleanup$
DECLARE
	org record;
	previous text := current_setting('app.current_org_id', true);
BEGIN
	FOR org IN SELECT id FROM auth.organization LOOP
		PERFORM set_config('app.current_org_id', org.id::text, true);
		DELETE FROM public.abac_grant g
		WHERE g.organization_id = org.id AND g.grantee_type = 'user'
		  AND NOT EXISTS (
			SELECT 1 FROM auth.member m
			WHERE m.organization_id = org.id AND m.user_id = g.grantee_id
		  );
	END LOOP;
	PERFORM set_config('app.current_org_id', COALESCE(previous, ''), true);
END;
$cleanup$;

-- Down Migration
-- The deleted grants are not brought back.

CREATE OR REPLACE FUNCTION abac_on_member_delete() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
	previous text := current_setting('app.current_org_id', true);
BEGIN
	PERFORM set_config('app.current_org_id', OLD.organization_id::text, true);

	DELETE FROM public.abac_role_member
	WHERE organization_id = OLD.organization_id AND user_id = OLD.user_id;

	PERFORM set_config('app.current_org_id', COALESCE(previous, ''), true);
	RETURN OLD;
END;
$$;
