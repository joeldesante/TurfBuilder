// @abac-public-file builds SQL fragments; reads nothing
// TODO: Review if this qualifies as a service later...

/**
 * SQL that reads a contact and its address in the flat location shape the
 * pages use (see `$lib/shared/utils/location-address.util` for the mapping, which
 * these expressions mirror). Internal to services.
 *
 * Current reads (the data browser, buckets, new lists) use the
 * `universe.v_contacts` view, which has these columns already. Lists and turfs
 * are snapshots, so their reads join the contact version they recorded
 * (`list_entry.record_id`, `turf_location.contact_id`) and the address version
 * they recorded (`address_id`), never the current ones.
 */

/** The flat first address line of address alias `a`. */
export function line1Sql(a: string): string {
	return `COALESCE(NULLIF(concat_ws(' ', ${a}.premises_number, ${a}.thoroughfare_pre_qualifier, ${a}.thoroughfare_name, ${a}.thoroughfare_type, ${a}.thoroughfare_post_qualifier), ''), ${a}.premises_name)`;
}

/** The flat second address line (the unit) of address alias `a`. */
export function line2Sql(a: string): string {
	return `NULLIF(concat_ws(' ', ${a}.unit_type, ${a}.unit_identifier), '')`;
}

/**
 * The contact's name: the value of its schema's identifier field, or the plain
 * `name` key when it has no schema.
 */
export function nameSql(c: string): string {
	return `COALESCE(
		NULLIF(${c}.metadata ->> (
			SELECT name_schema.identifier_field_id::text FROM universe.contact_schema name_schema
			 WHERE name_schema.id = ${c}.schema_id AND name_schema.org_id = ${c}.org_id), ''),
		NULLIF(${c}.metadata->>'name', ''))`;
}

/**
 * The flat location columns of contact alias `c` at address alias `a`:
 * `name`, `address_line_1`, `address_line_2`, `city`, `state_or_region`,
 * `postal_code`, `country_code`, `latitude`, `longitude`. Each prefixed with
 * `prefix` when given.
 */
export function locationColumns(c: string, a: string): string {
	return [
		`${nameSql(c)} AS name`,
		`${line1Sql(a)} AS address_line_1`,
		`${line2Sql(a)} AS address_line_2`,
		`${a}.locality AS city`,
		`${a}.region AS state_or_region`,
		`${a}.postcode AS postal_code`,
		`${a}.country_code::text AS country_code`,
		`ST_Y(${a}.coordinates) AS latitude`,
		`ST_X(${a}.coordinates) AS longitude`
	].join(',\n\t');
}

/**
 * Joins the live address of contact alias `c` as alias `a`. Org-scoped by the
 * contact's org, which the caller filters.
 */
export function currentAddressJoin(c: string, a: string): string {
	return `JOIN universe.org_address ${a} ON ${a}.entity_id = ${c}.address_entity_id AND ${a}.org_id = ${c}.org_id AND ${a}.valid_to IS NULL`;
}

/**
 * What labels contact alias `c`: the value stored under its schema's
 * identifier field id (schema alias `cs`, which may be a LEFT JOIN that found nothing), else the
 * full address text of address alias `a`, else its coordinates.
 */
export function identifierSql(c: string, cs: string, a: string): string {
	return `COALESCE(
		NULLIF(${c}.metadata ->> ${cs}.identifier_field_id::text, ''),
		NULLIF(concat_ws(', ', ${line1Sql(a)}, ${line2Sql(a)}, ${a}.locality, ${a}.region, ${a}.postcode), ''),
		CASE WHEN ${a}.coordinates IS NULL THEN NULL
		     ELSE round(ST_Y(${a}.coordinates)::numeric, 6)::text || ', ' || round(ST_X(${a}.coordinates)::numeric, 6)::text END
	)`;
}

/** Like `currentAddressJoin`, but keeps the contact when its address row is missing. */
export function currentAddressLeftJoin(c: string, a: string): string {
	return `LEFT JOIN universe.org_address ${a} ON ${a}.entity_id = ${c}.address_entity_id AND ${a}.org_id = ${c}.org_id AND ${a}.valid_to IS NULL`;
}
