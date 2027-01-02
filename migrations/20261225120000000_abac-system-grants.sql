-- Up Migration
-- System-wide grants (TB-275): an abac_grant with no organization_id covers
-- platform resources such as system settings, which belong to no org. It gives
-- nothing inside any org. Only users hold them, and each covers a whole type.

ALTER TABLE public.abac_grant ALTER COLUMN organization_id DROP NOT NULL;

ALTER TABLE public.abac_grant ADD CONSTRAINT abac_grant_system_check
	CHECK (organization_id IS NOT NULL OR (grantee_type = 'user' AND resource_id IS NULL));

-- System grants are visible and writable only while no org is set, so a request
-- working inside an org can neither read nor create one.
DROP POLICY org_isolation ON public.abac_grant;
CREATE POLICY org_isolation ON public.abac_grant
	USING (
		organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid
		OR (organization_id IS NULL AND NULLIF(current_setting('app.current_org_id', true), '') IS NULL)
	)
	WITH CHECK (
		organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid
		OR (organization_id IS NULL AND NULLIF(current_setting('app.current_org_id', true), '') IS NULL)
	);

-- Down Migration

DELETE FROM public.abac_grant WHERE organization_id IS NULL;

DROP POLICY org_isolation ON public.abac_grant;
CREATE POLICY org_isolation ON public.abac_grant
	USING (organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
	WITH CHECK (organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid);

ALTER TABLE public.abac_grant DROP CONSTRAINT abac_grant_system_check;
ALTER TABLE public.abac_grant ALTER COLUMN organization_id SET NOT NULL;
