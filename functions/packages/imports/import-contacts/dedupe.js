'use strict';

// Which rows are contacts the organization already has. The same keys are made from CSV
// rows and from database rows, so both sides are compared alike.

/** Match fields that are not schema fields. */
const CONTACT_ID = 'contact_id';
const ADDRESS = 'address';

/** Contacts read per fetch while indexing. */
const FETCH_SIZE = 5000;

const ADDRESS_PARTS = [
	'premises_name', 'premises_number', 'thoroughfare_pre_qualifier', 'thoroughfare_name',
	'thoroughfare_type', 'thoroughfare_post_qualifier', 'unit_identifier', 'locality', 'region',
	'postcode'
];

const normalize = (value) =>
	value === null || value === undefined ? '' : String(value).trim().toLowerCase().replace(/\s+/g, ' ');

const addressText = (address) =>
	ADDRESS_PARTS.map((part) => {
		const text = normalize(address[part]);
		// The stand-in name of a building nothing identifies is not address text.
		return part === 'premises_name' && text === 'unnamed place' ? '' : text;
	});

/** Whether there is any street or town to compare, and not only a country and a pin. */
const hasAddressText = (address) => addressText(address).some((text) => text !== '');

/** An address as text, or its coordinates (about a metre) when it has none. */
function addressKey(address) {
	if (hasAddressText(address)) {
		return [...addressText(address), normalize(address.country_code)].join('|');
	}
	return `@${Number(address.latitude).toFixed(5)},${Number(address.longitude).toFixed(5)}`;
}

/**
 * The key a contact matches others by, over the chosen fields other than the contact id.
 * Null when there is nothing to compare: no fields, or every chosen one is blank.
 */
function matchKey({ address, metadata }, matchFields) {
	const fields = matchFields.filter((field) => field !== CONTACT_ID);
	const values = fields.map((field) =>
		field === ADDRESS ? addressKey(address) : normalize(metadata[field])
	);
	return values.some((value) => value !== '') ? JSON.stringify(values) : null;
}

/**
 * A contact as it would be after a row updates it: cells with a value overwrite, blank ones
 * keep what is there, and the contact moves when the row names a different address.
 */
function merge(current, row) {
	const metadata = { ...current.metadata, ...row.metadata };
	const changedData = Object.keys(row.metadata).some(
		(key) => current.metadata[key] !== row.metadata[key]
	);
	const moved = hasAddressText(row.address) && addressKey(row.address) !== addressKey(current.address);
	return {
		changed: changedData || moved,
		moved,
		metadata,
		address: moved ? row.address : current.address
	};
}

/**
 * The schema's current contacts by id and by match key, oldest first, so that when several
 * already match, the oldest is the one a row finds. Must run inside a transaction.
 */
async function loadIndex(client, orgId, schemaId, matchFields) {
	const index = { byId: new Set(), byKey: new Map() };
	await client.query(
		`DECLARE contact_index NO SCROLL CURSOR FOR
		 SELECT c.entity_id, c.metadata, ${ADDRESS_PARTS.map((p) => `a.${p}`).join(', ')},
		        a.country_code::text AS country_code,
		        ST_Y(a.coordinates) AS latitude, ST_X(a.coordinates) AS longitude
		   FROM universe.org_contact c
		   JOIN universe.org_entity e ON e.id = c.entity_id AND e.org_id = c.org_id
		   JOIN universe.org_address a
		     ON a.entity_id = c.address_entity_id AND a.org_id = c.org_id AND a.valid_to IS NULL
		  WHERE c.org_id = '${uuid(orgId)}' AND c.schema_id = '${uuid(schemaId)}' AND c.valid_to IS NULL
		    AND NOT EXISTS (SELECT 1 FROM universe.location_suggestion s
		                     WHERE s.entity_id = c.entity_id AND s.org_id = c.org_id
		                       AND s.status = 'tentative')
		  ORDER BY e.created_at, e.id`
	);
	for (;;) {
		const { rows } = await client.query(`FETCH ${FETCH_SIZE} FROM contact_index`);
		for (const row of rows) {
			index.byId.add(row.entity_id);
			const key = matchKey({ address: row, metadata: row.metadata }, matchFields);
			if (key !== null && !index.byKey.has(key)) index.byKey.set(key, row.entity_id);
		}
		if (rows.length < FETCH_SIZE) break;
	}
	await client.query('CLOSE contact_index');
	return index;
}

// DECLARE takes no parameters, so the two ids are checked before they are written into it.
function uuid(value) {
	if (!/^[0-9a-f-]{36}$/i.test(value)) throw new Error('Not an id');
	return value;
}

module.exports = { CONTACT_ID, ADDRESS, addressKey, matchKey, merge, loadIndex };
