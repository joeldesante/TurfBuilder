'use strict';

const { randomUUID } = require('node:crypto');
const { blank, streetFields, unitFields } = require('./address');
const { CONTACT_ID, matchKey, merge } = require('./dedupe');

/** The contact kind every imported contact gets. The schema's fields are what describe it. */
const CONTACT_TYPE = 'business';

/** Used when a row names no country and the organization has no addresses yet. */
const FALLBACK_COUNTRY = 'US';

const CONTACT_DATA = 'contact.';

const BOOLEAN_TRUE = new Set(['true', 't', 'yes', 'y', '1']);
const BOOLEAN_FALSE = new Set(['false', 'f', 'no', 'n', '0']);

/** The country new addresses get when a row names none: the commonest among the org's addresses. */
async function defaultCountry(client, orgId) {
	const result = await client.query(
		`SELECT country_code FROM universe.org_address
		  WHERE org_id = $1 AND valid_to IS NULL
		  GROUP BY country_code ORDER BY count(*) DESC, country_code LIMIT 1`,
		[orgId]
	);
	return result.rows[0]?.country_code ?? FALLBACK_COUNTRY;
}

/** The schema's fields, in the order staff arranged them. */
async function loadFields(client, orgId, schemaId) {
	const result = await client.query(
		`SELECT id, type, required FROM universe.contact_schema_field
		  WHERE schema_id = $1 AND org_id = $2 ORDER BY position`,
		[schemaId, orgId]
	);
	return result.rows;
}

/** A cell as a typed value: undefined for blank, null when it does not fit the type. */
function typed(raw, type) {
	// The export puts an apostrophe before text a spreadsheet would run as a formula.
	const text = blank(raw)?.replace(/^'(?=[=+\-@])/, '') ?? null;
	if (text === null) return undefined;
	if (type === 'number') {
		const n = Number(text);
		return Number.isFinite(n) ? n : null;
	}
	if (type === 'boolean') {
		const lower = text.toLowerCase();
		if (BOOLEAN_TRUE.has(lower)) return true;
		if (BOOLEAN_FALSE.has(lower)) return false;
		return null;
	}
	return text;
}

/** The place a row is, or null when its coordinates are missing or not on the map. */
function point(cell) {
	const latitude = typed(cell('latitude'), 'number');
	const longitude = typed(cell('longitude'), 'number');
	if (typeof latitude !== 'number' || typeof longitude !== 'number') return null;
	if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
	return { latitude, longitude };
}

/**
 * One row as a contact at an address, or null when it cannot be imported: no usable
 * coordinates, or a required field of the schema that is blank or does not fit its type.
 */
function prepare(row, job, country) {
	const column = (key) => job.mapping[`${CONTACT_DATA}${key}`];
	const cell = (key) => (column(key) === undefined ? undefined : row[column(key)]);

	const where = point(cell);
	if (!where) return null;

	const metadata = {};
	for (const field of job.fields) {
		const index = job.mapping[field.id];
		const value = index === undefined ? undefined : typed(row[index], field.type);
		if (value === null || (value === undefined && field.required)) return null;
		if (value !== undefined) metadata[field.id] = value;
	}

	const line1 = blank(cell('address_line_1'));
	const line2 = blank(cell('address_line_2'));
	const city = blank(cell('city'));
	const region = blank(cell('state_or_region'));
	const postcode = blank(cell('postal_code'));
	const countryCode = (blank(cell('country_code')) ?? country).toUpperCase();
	if (!/^[A-Z]{2}$/.test(countryCode)) return null;

	const address = {
		...streetFields(line1, null),
		...unitFields(line2),
		dependent_locality: null,
		locality: city,
		region,
		postcode,
		country_code: countryCode,
		floor: null,
		...where
	};
	// People at the same address share one address. Spelling and case differences do not make a new one.
	const key = [line1, line2, city, region, postcode, countryCode]
		.map((part) => (part ?? '').toLowerCase().replace(/\s+/g, ' '))
		.join('|');

	const contactId = blank(cell('contact_id'))?.toLowerCase() ?? null;

	return { key, address, metadata, contactId };
}

/**
 * Splits rows into new contacts and updates of existing ones, counting duplicates that
 * change nothing. A row repeating an earlier new row of this batch is folded into it.
 * job.index learns the new contacts, so later rows and batches find them.
 */
function sortDuplicates(prepared, job) {
	const created = new Map();
	const matched = [];
	let duplicates = 0;
	let updated = 0;

	for (const item of prepared) {
		const key = matchKey(item, job.matchFields);
		const byId =
			job.matchFields.includes(CONTACT_ID) && job.index.byId.has(item.contactId);
		const target = byId ? item.contactId : key === null ? undefined : job.index.byKey.get(key);

		if (target === undefined) {
			const id = randomUUID();
			created.set(id, { ...item, id });
			job.index.byId.add(id);
			if (key !== null) job.index.byKey.set(key, id);
		} else if (job.onDuplicate !== 'update') {
			duplicates++;
		} else if (created.has(target)) {
			const earlier = created.get(target);
			const next = merge(earlier, item);
			if (next.changed) {
				created.set(target, {
					...earlier,
					key: next.moved ? item.key : earlier.key,
					address: next.address,
					metadata: next.metadata
				});
				updated++;
			} else {
				duplicates++;
			}
		} else {
			matched.push({ id: target, item });
		}
	}
	return { created: [...created.values()], matched, duplicates, updated };
}

/** The current version of each contact a batch updates, locked, by entity id. */
async function readCurrent(client, orgId, ids) {
	const result = await client.query(
		`SELECT c.entity_id, c.type, c.metadata, c.photo_keys, c.address_entity_id,
		        a.premises_name, a.premises_number, a.thoroughfare_pre_qualifier, a.thoroughfare_name,
		        a.thoroughfare_type, a.thoroughfare_post_qualifier, a.unit_identifier, a.locality,
		        a.region, a.postcode, a.country_code::text AS country_code,
		        ST_Y(a.coordinates) AS latitude, ST_X(a.coordinates) AS longitude
		   FROM universe.org_contact c
		   JOIN universe.org_address a
		     ON a.entity_id = c.address_entity_id AND a.org_id = c.org_id AND a.valid_to IS NULL
		  WHERE c.org_id = $1 AND c.entity_id = ANY($2::uuid[]) AND c.valid_to IS NULL
		  FOR UPDATE OF c`,
		[orgId, ids]
	);
	return new Map(
		result.rows.map((row) => [
			row.entity_id,
			{
				id: row.entity_id,
				type: row.type,
				metadata: row.metadata,
				photoKeys: row.photo_keys,
				addressId: row.address_entity_id,
				address: row,
				// Set to the row's address key when a row moves the contact.
				key: null,
				changed: false
			}
		])
	);
}

/** Applies the rows that matched contacts. Returns the ones that changed, and the counts. */
async function applyUpdates(client, orgId, matched, job) {
	let duplicates = 0;
	let updated = 0;
	if (matched.length === 0) return { updates: [], duplicates, updated };

	const current = await readCurrent(client, orgId, [...new Set(matched.map((m) => m.id))]);
	for (const { id, item } of matched) {
		const contact = current.get(id);
		// Deleted since the run began: the row is left out as a duplicate.
		const next = contact && merge(contact, item);
		if (!next?.changed) {
			duplicates++;
			continue;
		}
		contact.metadata = next.metadata;
		contact.address = next.address;
		if (next.moved) contact.key = item.key;
		contact.changed = true;
		updated++;
		// A contact found by its id may now have new values for later rows to match.
		const key = matchKey(contact, job.matchFields);
		if (key !== null && !job.index.byKey.has(key)) job.index.byKey.set(key, id);
	}
	return { updates: [...current.values()].filter((c) => c.changed), duplicates, updated };
}

const ADDRESS_COLUMNS = [
	'premises_name', 'premises_number', 'thoroughfare_name', 'thoroughfare_type',
	'thoroughfare_pre_qualifier', 'thoroughfare_post_qualifier', 'dependent_locality', 'locality',
	'region', 'postcode', 'country_code', 'unit_type', 'unit_identifier', 'floor'
];

/**
 * Writes one batch of rows inside the transaction it is given: the addresses the rows are at
 * (reusing ones an earlier row or import made), then a contact for each row. Rows are arrays
 * of cells, and job.mapping says which cell fills which field. With match fields, rows
 * that are contacts already are skipped or written as new versions of them. Returns how many
 * rows could not be imported, were duplicates that changed nothing, and updated a contact.
 */
async function importBatch(client, orgId, rows, job) {
	job.country ??= await defaultCountry(client, orgId);
	job.fields ??= await loadFields(client, orgId, job.schemaId);

	const prepared = [];
	for (const row of rows) {
		const item = prepare(row, job, job.country);
		if (item) prepared.push(item);
	}
	const skipped = rows.length - prepared.length;
	if (prepared.length === 0) return { skipped, duplicates: 0, updated: 0 };

	const matching = job.matchFields?.length > 0;
	const sorted = matching
		? sortDuplicates(prepared, job)
		: {
				created: prepared.map((item) => ({ ...item, id: randomUUID() })),
				matched: [],
				duplicates: 0,
				updated: 0
			};
	const applied = await applyUpdates(client, orgId, sorted.matched, job);
	const counts = {
		skipped,
		duplicates: sorted.duplicates + applied.duplicates,
		updated: sorted.updated + applied.updated
	};
	if (sorted.created.length === 0 && applied.updates.length === 0) return counts;

	// New contacts and contacts that move both need an address for their row.
	const placed = [...sorted.created, ...applied.updates.filter((u) => u.key !== null)];

	// Which addresses already exist. source_ref is indexed, so this stays quick on a big org.
	const refOf = (key) => `csv-import:${key}`;
	const keys = [...new Set(placed.map((item) => item.key))];
	const existing = await client.query(
		`SELECT e.id, e.source_ref FROM universe.org_entity e
		  WHERE e.org_id = $1 AND e.source_ref = ANY($2::text[])
		    AND EXISTS (SELECT 1 FROM universe.org_address a
		                 WHERE a.entity_id = e.id AND a.org_id = $1 AND a.valid_to IS NULL)`,
		[orgId, keys.map(refOf)]
	);
	const addressIdOf = new Map(existing.rows.map((r) => [r.source_ref, r.id]));

	const created = [];
	for (const key of keys) {
		if (addressIdOf.has(refOf(key))) continue;
		const id = randomUUID();
		addressIdOf.set(refOf(key), id);
		created.push({ id, key, address: placed.find((item) => item.key === key).address });
	}

	const contacts = sorted.created.map((item) => ({
		id: item.id,
		addressId: addressIdOf.get(refOf(item.key)),
		metadata: JSON.stringify(item.metadata)
	}));
	const source = `csv-import:${job.id}`;

	// Every identity first: addresses (carrying their reuse key) and contacts.
	await client.query(
		`INSERT INTO universe.org_entity (id, org_id, source_ref)
		 SELECT t.id, $1::uuid, t.source_ref
		   FROM unnest($2::uuid[], $3::text[]) AS t(id, source_ref)`,
		[
			orgId,
			[...created.map((a) => a.id), ...contacts.map((c) => c.id)],
			[...created.map((a) => refOf(a.key)), ...contacts.map(() => null)]
		]
	);

	if (created.length > 0) {
		const column = (name) => created.map((a) => a.address[name]);
		await client.query(
			`INSERT INTO universe.org_address
			   (org_id, entity_id, ${ADDRESS_COLUMNS.join(', ')}, coordinates, authored_by, source)
			 SELECT $1::uuid, t.entity_id, ${ADDRESS_COLUMNS.map((c) => `t.${c}`).join(', ')},
			        ST_SetSRID(ST_MakePoint(t.longitude, t.latitude), 4326), $2::uuid, $3::text
			   FROM unnest($4::uuid[], ${ADDRESS_COLUMNS.map((_, i) => `$${i + 5}::text[]`).join(', ')},
			               $${ADDRESS_COLUMNS.length + 5}::float8[], $${ADDRESS_COLUMNS.length + 6}::float8[])
			        AS t(entity_id, ${ADDRESS_COLUMNS.join(', ')}, longitude, latitude)`,
			[
				orgId,
				job.createdBy,
				source,
				created.map((a) => a.id),
				...ADDRESS_COLUMNS.map(column),
				column('longitude'),
				column('latitude')
			]
		);
	}

	await client.query(
		`INSERT INTO universe.org_contact
		   (org_id, entity_id, type, address_entity_id, metadata, schema_id, authored_by, source)
		 SELECT $1::uuid, t.entity_id, $2::text, t.address_entity_id, t.metadata::jsonb,
		        $3::uuid, $4::uuid, $5::text
		   FROM unnest($6::uuid[], $7::uuid[], $8::text[]) AS t(entity_id, address_entity_id, metadata)`,
		[
			orgId,
			CONTACT_TYPE,
			job.schemaId,
			job.createdBy,
			source,
			contacts.map((c) => c.id),
			contacts.map((c) => c.addressId),
			contacts.map((c) => c.metadata)
		]
	);

	if (applied.updates.length > 0) {
		const ids = applied.updates.map((u) => u.id);
		await client.query(
			`UPDATE universe.org_contact SET valid_to = now()
			  WHERE org_id = $1 AND entity_id = ANY($2::uuid[]) AND valid_to IS NULL`,
			[orgId, ids]
		);
		await client.query(
			`INSERT INTO universe.org_contact
			   (org_id, entity_id, type, address_entity_id, metadata, photo_keys, schema_id, authored_by, source)
			 SELECT $1::uuid, t.entity_id, t.type, t.address_entity_id, t.metadata::jsonb,
			        ARRAY(SELECT jsonb_array_elements_text(t.photo_keys::jsonb)),
			        $2::uuid, $3::uuid, $4::text
			   FROM unnest($5::uuid[], $6::text[], $7::uuid[], $8::text[], $9::text[])
			        AS t(entity_id, type, address_entity_id, metadata, photo_keys)`,
			[
				orgId,
				job.schemaId,
				job.createdBy,
				source,
				ids,
				applied.updates.map((u) => u.type),
				applied.updates.map((u) => (u.key === null ? u.addressId : addressIdOf.get(refOf(u.key)))),
				applied.updates.map((u) => JSON.stringify(u.metadata)),
				applied.updates.map((u) => JSON.stringify(u.photoKeys ?? []))
			]
		);
	}

	return counts;
}

module.exports = { importBatch, prepare, FALLBACK_COUNTRY };
