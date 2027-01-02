-- Up Migration
-- The admin role is shown as 'Administrator'. Its system_key stays 'admin'.

CREATE OR REPLACE FUNCTION abac_create_system_roles(org uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
	admin_id uuid;
BEGIN
	INSERT INTO public.abac_role (organization_id, name, system_key)
	VALUES (org, 'Administrator', 'admin')
	RETURNING id INTO admin_id;

	INSERT INTO public.abac_role (organization_id, name, system_key)
	VALUES (org, 'Everyone', 'everyone');

	INSERT INTO public.abac_grant (organization_id, resource_type, resource_id, grantee_type, grantee_id, actions)
	VALUES (org, '*', NULL, 'role', admin_id, ARRAY['*']);
END;
$$;

-- One org at a time so RLS sees each org's own rows.
DO $rename$
DECLARE
	org record;
	previous text := current_setting('app.current_org_id', true);
BEGIN
	FOR org IN SELECT id FROM auth.organization LOOP
		PERFORM set_config('app.current_org_id', org.id::text, true);
		UPDATE public.abac_role SET name = 'Administrator'
		WHERE organization_id = org.id AND system_key = 'admin';
	END LOOP;
	PERFORM set_config('app.current_org_id', COALESCE(previous, ''), true);
END;
$rename$;

-- Down Migration

CREATE OR REPLACE FUNCTION abac_create_system_roles(org uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
	admin_id uuid;
BEGIN
	INSERT INTO public.abac_role (organization_id, name, system_key)
	VALUES (org, 'Admin', 'admin')
	RETURNING id INTO admin_id;

	INSERT INTO public.abac_role (organization_id, name, system_key)
	VALUES (org, 'Everyone', 'everyone');

	INSERT INTO public.abac_grant (organization_id, resource_type, resource_id, grantee_type, grantee_id, actions)
	VALUES (org, '*', NULL, 'role', admin_id, ARRAY['*']);
END;
$$;

-- One org at a time so RLS sees each org's own rows.
DO $rename$
DECLARE
	org record;
	previous text := current_setting('app.current_org_id', true);
BEGIN
	FOR org IN SELECT id FROM auth.organization LOOP
		PERFORM set_config('app.current_org_id', org.id::text, true);
		UPDATE public.abac_role SET name = 'Admin'
		WHERE organization_id = org.id AND system_key = 'admin';
	END LOOP;
	PERFORM set_config('app.current_org_id', COALESCE(previous, ''), true);
END;
$rename$;
