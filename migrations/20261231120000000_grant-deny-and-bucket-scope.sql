-- Up Migration
-- A grant can now take away as well as give, and can be limited to one bucket
-- and what is inside it. An action in neither list is inherited.

ALTER TABLE public.abac_grant ADD COLUMN denied text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.abac_grant ADD COLUMN bucket_id uuid REFERENCES universe.bucket(id) ON DELETE CASCADE;

ALTER TABLE public.abac_grant ALTER COLUMN actions SET DEFAULT '{}';
ALTER TABLE public.abac_grant DROP CONSTRAINT abac_grant_actions_check;
ALTER TABLE public.abac_grant ADD CONSTRAINT abac_grant_says_something
	CHECK (cardinality(actions) > 0 OR cardinality(denied) > 0);
ALTER TABLE public.abac_grant ADD CONSTRAINT abac_grant_bucket_check
	CHECK (bucket_id IS NULL OR (organization_id IS NOT NULL AND resource_id IS NULL));

DROP INDEX public.abac_grant_target_idx;
CREATE UNIQUE INDEX abac_grant_target_idx
	ON public.abac_grant (organization_id, resource_type, resource_id, bucket_id, grantee_type, grantee_id)
	NULLS NOT DISTINCT;

-- Down Migration

DELETE FROM public.abac_grant WHERE bucket_id IS NOT NULL OR cardinality(actions) = 0;

DROP INDEX public.abac_grant_target_idx;
ALTER TABLE public.abac_grant DROP CONSTRAINT abac_grant_bucket_check;
ALTER TABLE public.abac_grant DROP CONSTRAINT abac_grant_says_something;
ALTER TABLE public.abac_grant DROP COLUMN bucket_id;
ALTER TABLE public.abac_grant DROP COLUMN denied;
ALTER TABLE public.abac_grant ALTER COLUMN actions DROP DEFAULT;
ALTER TABLE public.abac_grant ADD CONSTRAINT abac_grant_actions_check CHECK (cardinality(actions) > 0);
CREATE UNIQUE INDEX abac_grant_target_idx
	ON public.abac_grant (organization_id, resource_type, resource_id, grantee_type, grantee_id)
	NULLS NOT DISTINCT;
