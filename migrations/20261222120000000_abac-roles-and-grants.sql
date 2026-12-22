-- Up Migration
-- Attribute-based access control (TB-275). policies.toml decides each request;
-- these tables supply what it reads: subject.roles (abac_role_member) and
-- resource.grantees (abac_grant).
--
-- Every org has two system roles: 'admin' (a grant on every type and action)
-- and 'everyone' (every member, no grants). Canvassers get row grants on one
-- turf and its survey when they enter its code.

CREATE TABLE public.abac_role (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	organization_id uuid NOT NULL REFERENCES auth.organization(id) ON DELETE CASCADE,
	name text NOT NULL CHECK (btrim(name) <> ''),
	-- Set on the two roles every org is created with; null on roles staff make.
	system_key text CHECK (system_key IN ('admin', 'everyone')),
	created_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (organization_id, name),
	UNIQUE (organization_id, system_key),
	-- Lets abac_role_member require that a role and its member share an org.
	UNIQUE (id, organization_id)
);

CREATE TABLE public.abac_role_member (
	role_id uuid NOT NULL,
	user_id uuid NOT NULL REFERENCES auth.user(id) ON DELETE CASCADE,
	organization_id uuid NOT NULL REFERENCES auth.organization(id) ON DELETE CASCADE,
	created_at timestamptz NOT NULL DEFAULT now(),
	PRIMARY KEY (role_id, user_id),
	FOREIGN KEY (role_id, organization_id)
		REFERENCES public.abac_role(id, organization_id) ON DELETE CASCADE
);

CREATE INDEX abac_role_member_user_idx ON public.abac_role_member (organization_id, user_id);

CREATE TABLE public.abac_grant (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	organization_id uuid NOT NULL REFERENCES auth.organization(id) ON DELETE CASCADE,
	-- A resource type such as 'survey', or '*' for every type.
	resource_type text NOT NULL CHECK (resource_type = '*' OR resource_type ~ '^[a-z][a-z0-9_]*$'),
	-- One resource, or null for every resource of resource_type in the org.
	resource_id uuid,
	grantee_type text NOT NULL CHECK (grantee_type IN ('user', 'role')),
	-- A user id or an abac_role id, as grantee_type says.
	grantee_id uuid NOT NULL,
	-- Actions such as 'survey:read', or '*' for every action.
	actions text[] NOT NULL CHECK (cardinality(actions) > 0),
	created_at timestamptz NOT NULL DEFAULT now(),
	CHECK (resource_type <> '*' OR resource_id IS NULL)
);

-- One grant per grantee per resource (or per type); also the lookup index.
CREATE UNIQUE INDEX abac_grant_target_idx
	ON public.abac_grant (organization_id, resource_type, resource_id, grantee_type, grantee_id)
	NULLS NOT DISTINCT;

ALTER TABLE public.abac_role ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.abac_role FORCE ROW LEVEL SECURITY;
CREATE POLICY org_isolation ON public.abac_role
	USING (organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
	WITH CHECK (organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid);

ALTER TABLE public.abac_role_member ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.abac_role_member FORCE ROW LEVEL SECURITY;
CREATE POLICY org_isolation ON public.abac_role_member
	USING (organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
	WITH CHECK (organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid);

ALTER TABLE public.abac_grant ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.abac_grant FORCE ROW LEVEL SECURITY;
CREATE POLICY org_isolation ON public.abac_grant
	USING (organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
	WITH CHECK (organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid);

-- A deleted role takes its grants with it (grantee_id cannot be a foreign key).
CREATE FUNCTION abac_role_drop_grants() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	DELETE FROM public.abac_grant
	WHERE organization_id = OLD.organization_id AND grantee_type = 'role' AND grantee_id = OLD.id;
	RETURN OLD;
END;
$$;

CREATE TRIGGER abac_role_drop_grants
	AFTER DELETE ON public.abac_role
	FOR EACH ROW EXECUTE FUNCTION abac_role_drop_grants();

-- Creates an org's two system roles and the admin role's grant on everything.
-- Callers must have set app.current_org_id to the org.
CREATE FUNCTION abac_create_system_roles(org uuid) RETURNS void LANGUAGE plpgsql AS $$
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

-- better-auth writes auth.organization and auth.member without
-- app.current_org_id, which the abac tables' RLS needs. These triggers set it
-- to the row's org for their own writes and then put back what was there.

CREATE FUNCTION abac_on_organization_insert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
	previous text := current_setting('app.current_org_id', true);
BEGIN
	PERFORM set_config('app.current_org_id', NEW.id::text, true);
	PERFORM abac_create_system_roles(NEW.id);
	PERFORM set_config('app.current_org_id', COALESCE(previous, ''), true);
	RETURN NEW;
END;
$$;

CREATE TRIGGER abac_on_organization_insert
	AFTER INSERT ON auth.organization
	FOR EACH ROW EXECUTE FUNCTION abac_on_organization_insert();

-- A new member joins the 'everyone' role, and owners and admins the 'admin'
-- role too. Later changes to auth.member.role do not move anyone between roles.
CREATE FUNCTION abac_on_member_insert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
	previous text := current_setting('app.current_org_id', true);
BEGIN
	PERFORM set_config('app.current_org_id', NEW.organization_id::text, true);

	INSERT INTO public.abac_role_member (role_id, user_id, organization_id)
	SELECT r.id, NEW.user_id, NEW.organization_id
	FROM public.abac_role r
	WHERE r.organization_id = NEW.organization_id
	  AND (r.system_key = 'everyone' OR (r.system_key = 'admin' AND NEW.role IN ('owner', 'admin')))
	ON CONFLICT DO NOTHING;

	PERFORM set_config('app.current_org_id', COALESCE(previous, ''), true);
	RETURN NEW;
END;
$$;

CREATE TRIGGER abac_on_member_insert
	AFTER INSERT ON auth.member
	FOR EACH ROW EXECUTE FUNCTION abac_on_member_insert();

-- A member who leaves loses their roles in that org.
CREATE FUNCTION abac_on_member_delete() RETURNS trigger LANGUAGE plpgsql AS $$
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

CREATE TRIGGER abac_on_member_delete
	AFTER DELETE ON auth.member
	FOR EACH ROW EXECUTE FUNCTION abac_on_member_delete();

-- Backfill, one org at a time so RLS sees each org's own rows.
DO $backfill$
DECLARE
	org record;
	previous text := current_setting('app.current_org_id', true);
BEGIN
	FOR org IN SELECT id FROM auth.organization LOOP
		PERFORM set_config('app.current_org_id', org.id::text, true);
		PERFORM abac_create_system_roles(org.id);

		INSERT INTO public.abac_role_member (role_id, user_id, organization_id)
		SELECT r.id, m.user_id, m.organization_id
		FROM auth.member m
		JOIN public.abac_role r ON r.organization_id = m.organization_id
		WHERE m.organization_id = org.id
		  AND (r.system_key = 'everyone' OR (r.system_key = 'admin' AND m.role IN ('owner', 'admin')));

		-- Canvassers already on a turf keep it: the grants entering its code gives.
		INSERT INTO public.abac_grant (organization_id, resource_type, resource_id, grantee_type, grantee_id, actions)
		SELECT tu.org_id, 'turf', tu.turf_id, 'user', tu.user_id, ARRAY['turf:read', 'turf:canvass']
		FROM universe.turf_user tu
		WHERE tu.org_id = org.id
		ON CONFLICT DO NOTHING;

		INSERT INTO public.abac_grant (organization_id, resource_type, resource_id, grantee_type, grantee_id, actions)
		SELECT DISTINCT tu.org_id, 'survey', t.survey_id, 'user', tu.user_id, ARRAY['survey:read']
		FROM universe.turf_user tu
		JOIN universe.turf t ON t.id = tu.turf_id AND t.org_id = tu.org_id
		WHERE tu.org_id = org.id AND t.survey_id IS NOT NULL
		ON CONFLICT DO NOTHING;
	END LOOP;
	PERFORM set_config('app.current_org_id', COALESCE(previous, ''), true);
END;
$backfill$;

-- Down Migration

DROP TRIGGER abac_on_member_delete ON auth.member;
DROP TRIGGER abac_on_member_insert ON auth.member;
DROP TRIGGER abac_on_organization_insert ON auth.organization;
DROP FUNCTION abac_on_member_delete();
DROP FUNCTION abac_on_member_insert();
DROP FUNCTION abac_on_organization_insert();
DROP FUNCTION abac_create_system_roles(uuid);
DROP TABLE public.abac_grant;
DROP TABLE public.abac_role_member;
DROP TABLE public.abac_role;
DROP FUNCTION abac_role_drop_grants();
