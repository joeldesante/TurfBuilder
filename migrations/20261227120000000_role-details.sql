-- Up Migration
-- What the roles page shows and orders by. A lower weight ranks higher: the
-- admin role is 0, and roles staff make count up from 1.

ALTER TABLE public.abac_role ADD COLUMN description text NOT NULL DEFAULT '';
ALTER TABLE public.abac_role ADD COLUMN weight integer NOT NULL DEFAULT 0;

-- Down Migration

ALTER TABLE public.abac_role DROP COLUMN weight;
ALTER TABLE public.abac_role DROP COLUMN description;
