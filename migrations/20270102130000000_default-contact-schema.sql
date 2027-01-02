-- Up Migration
-- Contacts copied from locations (and any made one at a time since) name no
-- schema, so they have no schema tab, no field filters, and a CSV import never
-- matches them. Each org that has such contacts gets a default schema of their
-- shape, a required text field "Name" that labels the contact, and every
-- version of theirs is moved onto it: metadata {"name": "Shop"} becomes
-- {"<field id>": "Shop"}. Old versions move too, because lists and turfs read
-- the version they recorded. An empty name is left out, so the contact is
-- labelled by its address.
--
-- The address, pin and photos are not metadata and do not change.

-- The tables are under forced row-level security, so each org is changed with
-- its own id set.
DO $$
DECLARE
	org record;
	previous text := current_setting('app.current_org_id', true);
	new_schema uuid;
	name_field uuid;
	new_name text;
	suffix integer;
	remaining integer;
BEGIN
	FOR org IN SELECT id FROM auth.organization LOOP
		PERFORM set_config('app.current_org_id', org.id::text, true);

		CONTINUE WHEN NOT EXISTS (
			SELECT 1 FROM universe.org_contact
			WHERE org_id = org.id AND schema_id IS NULL AND type = 'business'
		);

		-- Staff may already have a schema called Business, with other fields.
		new_name := 'Business';
		suffix := 2;
		WHILE EXISTS (
			SELECT 1 FROM universe.contact_schema
			WHERE org_id = org.id AND lower(schema_name) = lower(new_name)
		) LOOP
			new_name := 'Business ' || suffix;
			suffix := suffix + 1;
		END LOOP;

		INSERT INTO universe.contact_schema (org_id, schema_name, position)
		SELECT org.id, new_name, COALESCE(max(position) + 1, 0)
		FROM universe.contact_schema WHERE org_id = org.id
		RETURNING id INTO new_schema;

		INSERT INTO universe.contact_schema_field (org_id, schema_id, name, type, required, position)
		VALUES (org.id, new_schema, 'Name', 'text', true, 0)
		RETURNING id INTO name_field;

		UPDATE universe.contact_schema SET identifier_field_id = name_field
		WHERE id = new_schema AND org_id = org.id;

		UPDATE universe.org_contact
		SET schema_id = new_schema,
		    metadata = (metadata - 'name') || CASE
				WHEN btrim(COALESCE(metadata ->> 'name', '')) = '' THEN '{}'::jsonb
				ELSE jsonb_build_object(name_field::text, metadata ->> 'name')
			END
		WHERE org_id = org.id AND schema_id IS NULL AND type = 'business';

		SELECT count(*) INTO remaining FROM universe.org_contact
		WHERE org_id = org.id AND type = 'business' AND schema_id IS NULL;
		IF remaining > 0 THEN
			RAISE EXCEPTION 'Organization % still has % contacts with no schema', org.id, remaining;
		END IF;
	END LOOP;
	PERFORM set_config('app.current_org_id', COALESCE(previous, ''), true);
END $$;

-- A contact's name is the value of its schema's identifier field, or the plain
-- "name" key when it has no schema. Matches nameSql in
-- $lib/server/services/contacts/contact-columns.service.ts.
CREATE OR REPLACE VIEW universe.v_contacts AS
SELECT c.id,
	'org_contact'::text AS source,
	c.entity_id,
	c.type,
	c.metadata,
	COALESCE(NULLIF(c.metadata ->> cs.identifier_field_id::text, ''), NULLIF(c.metadata ->> 'name', '')) AS name,
	COALESCE(NULLIF(concat_ws(' '::text, a.premises_number, a.thoroughfare_pre_qualifier, a.thoroughfare_name, a.thoroughfare_type, a.thoroughfare_post_qualifier), ''::text), a.premises_name) AS address_line_1,
	NULLIF(concat_ws(' '::text, a.unit_type, a.unit_identifier), ''::text) AS address_line_2,
	a.locality AS city,
	a.region AS state_or_region,
	a.postcode AS postal_code,
	a.country_code::text AS country_code,
	a.coordinates,
	c.photo_keys,
	a.id AS address_id,
	c.address_entity_id,
	c.schema_id
FROM universe.org_contact c
	JOIN universe.org_address a ON a.entity_id = c.address_entity_id AND a.org_id = c.org_id AND a.valid_to IS NULL
	LEFT JOIN universe.contact_schema cs ON cs.id = c.schema_id AND cs.org_id = c.org_id
WHERE c.valid_to IS NULL
	AND c.org_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)::uuid
	AND NOT (EXISTS (
		SELECT 1
		FROM universe.location_suggestion ls
		WHERE ls.entity_id = c.entity_id AND ls.status = 'tentative'::text
	));

-- Down Migration
