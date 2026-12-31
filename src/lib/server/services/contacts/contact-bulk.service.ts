import type { PoolClient } from 'pg';
import { withOrgTransaction } from '$lib/server/services/platform/database.service';
import { requireActiveMembership } from '$lib/server/services/access/list-access.service';
import { abacResource } from '$lib/server/services/access/abac.service';
import { CONTACT_FROM, contactWhere } from '$lib/server/services/contacts/contact-schemas.service';
import {
	identifierSql,
	line1Sql,
	line2Sql
} from '$lib/server/services/contacts/contact-columns.service';
import { CONTACT_DATA_FIELDS } from '$lib/shared/utils/contact-data-fields.util';
import { toCsv, type CsvValue } from '$lib/server/utils/csv.util';
import { logger } from '$lib/server/utils/logger.util';
import type { ContactSelection } from '$lib/shared/types/contact-selection.types';

const contacts = abacResource('contact');

/** The WHERE clause for a selection, over `CONTACT_FROM`. */
function selectionWhere(orgId: string, selection: ContactSelection) {
	const query = selection.all
		? contactWhere(orgId, selection.schemaId, {
				search: selection.search,
				filters: selection.filters
			})
		: contactWhere(orgId, null, {});

	if (!selection.all) {
		query.where += ` AND c.entity_id = ANY(${query.param(selection.ids)}::uuid[])`;
	} else if (selection.excludedIds.length > 0) {
		query.where += ` AND c.entity_id <> ALL(${query.param(selection.excludedIds)}::uuid[])`;
	}
	return query;
}

/**
 * Soft-deletes the selected contacts, as deleting a location does: their current
 * versions are closed, and so are addresses nothing else is at. History, lists
 * and turfs keep the versions they recorded. Contacts already deleted are
 * passed over. 404 unless the caller is a member, 403 without `contact.delete`.
 */
export async function deleteContacts(
	userId: string,
	orgId: string,
	selection: ContactSelection
): Promise<{ deleted: number }> {
	await requireActiveMembership(userId, orgId);
	await contacts.require(userId, orgId, null, 'delete');

	const deleted = await withOrgTransaction(orgId, async (client) => {
		const { where, params, param } = selectionWhere(orgId, selection);
		const closed = await client.query<{ address_entity_id: string }>(
			`UPDATE universe.org_contact SET valid_to = now()
			  WHERE org_id = ${param(orgId)} AND valid_to IS NULL
			    AND id IN (SELECT c.id ${CONTACT_FROM} WHERE ${where})
			  RETURNING address_entity_id`,
			params
		);
		if (closed.rows.length > 0) {
			await retireUnusedAddresses(
				client,
				orgId,
				closed.rows.map((row) => row.address_entity_id)
			);
		}
		return closed.rows.length;
	});

	logger.info({ organizationId: orgId, rowCount: deleted }, 'Contacts deleted in bulk');
	return { deleted };
}

async function retireUnusedAddresses(
	client: PoolClient,
	orgId: string,
	addressEntityIds: string[]
): Promise<void> {
	await client.query(
		`UPDATE universe.org_address a SET valid_to = now()
		  WHERE a.org_id = $1 AND a.entity_id = ANY($2::uuid[]) AND a.valid_to IS NULL
		    AND NOT EXISTS (SELECT 1 FROM universe.org_contact c
		                     WHERE c.org_id = a.org_id AND c.address_entity_id = a.entity_id
		                       AND c.valid_to IS NULL)`,
		[orgId, addressEntityIds]
	);
}

interface ExportRow {
	schema_id: string | null;
	schema_name: string | null;
	identifier: string | null;
	metadata: Record<string, CsvValue>;
	address_line_1: string | null;
	address_line_2: string | null;
	city: string | null;
	state_or_region: string | null;
	postal_code: string | null;
	country_code: string | null;
	latitude: number | null;
	longitude: number | null;
}

/**
 * The selected contacts as CSV, newest first: identifier, schema, one column per
 * field name, then the address and coordinates under the names the importer
 * reads. A contact with no schema has a column per key it was stored with.
 * 404 unless the caller is a member, 403 without `contact.read`.
 */
export async function exportContacts(
	userId: string,
	orgId: string,
	selection: ContactSelection
): Promise<string> {
	await requireActiveMembership(userId, orgId);
	await contacts.require(userId, orgId, null, 'read');

	return withOrgTransaction(orgId, async (client) => {
		const { where, params } = selectionWhere(orgId, selection);
		const { rows } = await client.query<ExportRow>(
			`SELECT c.schema_id, cs.schema_name, c.metadata,
			        ${identifierSql('c', 'cs', 'a')} AS identifier,
			        ${line1Sql('a')} AS address_line_1,
			        ${line2Sql('a')} AS address_line_2,
			        a.locality AS city, a.region AS state_or_region, a.postcode AS postal_code,
			        a.country_code::text AS country_code,
			        ST_Y(a.coordinates) AS latitude, ST_X(a.coordinates) AS longitude
			 ${CONTACT_FROM}
			 WHERE ${where}
			 ORDER BY c.valid_from DESC, c.id`,
			params
		);

		const schemaIds = [...new Set(rows.flatMap((row) => row.schema_id ?? []))];
		const fields = await client.query<{ id: string; schema_id: string; name: string }>(
			`SELECT f.id, f.schema_id, f.name
			 FROM universe.contact_schema_field f
			 JOIN universe.contact_schema s ON s.id = f.schema_id AND s.org_id = f.org_id
			 WHERE f.org_id = $1 AND f.schema_id = ANY($2::uuid[])
			 ORDER BY s.position, s.schema_name, f.position`,
			[orgId, schemaIds]
		);

		return buildCsv(rows, fields.rows);
	});
}

function buildCsv(
	rows: ExportRow[],
	fields: { id: string; schema_id: string; name: string }[]
): string {
	// Fields of different schemas that share a name share a column.
	const columns = new Map<string, { name: string; keys: Set<string> }>();
	const addKey = (name: string, key: string) => {
		const column = columns.get(name.toLowerCase()) ?? { name, keys: new Set<string>() };
		column.keys.add(key);
		columns.set(name.toLowerCase(), column);
	};
	for (const field of fields) addKey(field.name, field.id);
	for (const row of rows) {
		if (row.schema_id === null) {
			for (const key of Object.keys(row.metadata)) addKey(key, key);
		}
	}

	const headers = [
		'Identifier',
		'Schema',
		...[...columns.values()].map((column) => column.name),
		...CONTACT_DATA_FIELDS.map((field) => field.name)
	];

	return toCsv(
		headers,
		rows.map((row) => [
			row.identifier,
			row.schema_name,
			...[...columns.values()].map((column) => {
				const key = [...column.keys].find((k) => row.metadata[k] !== undefined);
				return key === undefined ? null : row.metadata[key];
			}),
			...CONTACT_DATA_FIELDS.map((field) => row[field.key as keyof ExportRow] as CsvValue)
		])
	);
}
