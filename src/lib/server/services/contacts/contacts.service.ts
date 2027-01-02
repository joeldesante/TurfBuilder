import type { PoolClient } from 'pg';
import { validateContactMetadata } from '$lib/shared/contact-types';
import type {
	ContactFields,
	CurrentContact,
	PreviousContactVersion
} from '$lib/server/types/contacts.types';

export class ContactError extends Error {}

/**
 * Checks what the database cannot: the metadata fits its type, and the
 * address is a live address in this org (the foreign key only proves it is
 * some entity).
 */
async function checkFields(
	client: PoolClient,
	orgId: string,
	fields: ContactFields
): Promise<Record<string, unknown>> {
	const checked = validateContactMetadata(fields.type, fields.metadata);
	if (!checked.ok) throw new ContactError(checked.error);

	const address = await client.query(
		`SELECT 1 FROM universe.org_address
		  WHERE entity_id = $1 AND org_id = $2 AND valid_to IS NULL`,
		[fields.addressEntityId, orgId]
	);
	if (address.rows.length === 0) {
		throw new ContactError('The address for this contact no longer exists.');
	}

	return checked.metadata;
}

async function insertVersion(
	client: PoolClient,
	orgId: string,
	entityId: string,
	fields: ContactFields,
	metadata: Record<string, unknown>,
	authoredBy: string | null,
	source: string
): Promise<string> {
	const version = await client.query<{ id: string }>(
		`INSERT INTO universe.org_contact
			(org_id, entity_id, type, address_entity_id, metadata, photo_keys, authored_by, source,
			 schema_id)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8,
		         -- A new version keeps the schema of the one before it.
		         (SELECT schema_id FROM universe.org_contact
		           WHERE org_id = $1 AND entity_id = $2 ORDER BY valid_from DESC LIMIT 1))
		 RETURNING id`,
		[
			orgId,
			entityId,
			fields.type,
			fields.addressEntityId,
			JSON.stringify(metadata),
			fields.photoKeys ?? [],
			authoredBy,
			source
		]
	);
	return version.rows[0].id;
}

/**
 * Creates a contact. Pass `entityId` to make an existing entity the contact,
 * as the location migration does; otherwise a new entity is created.
 *
 * @returns the contact's entity id and its first version id
 */
export async function insertContact(
	client: PoolClient,
	orgId: string,
	fields: ContactFields,
	authoredBy: string | null,
	source: string,
	entityId: string | null = null
): Promise<{ entityId: string; versionId: string }> {
	const metadata = await checkFields(client, orgId, fields);

	let id = entityId;
	if (!id) {
		const entity = await client.query<{ id: string }>(
			`INSERT INTO universe.org_entity (org_id) VALUES ($1) RETURNING id`,
			[orgId]
		);
		id = entity.rows[0].id;
	}

	const versionId = await insertVersion(client, orgId, id, fields, metadata, authoredBy, source);
	return { entityId: id, versionId };
}

/**
 * The metadata of a contact after its name is set to the one in `metadata`.
 * With a schema the name is stored under the identifier field's id, and the
 * values of the other fields are kept. With no name the key is left out.
 */
function renamed(
	previous: PreviousContactVersion | undefined,
	metadata: Record<string, unknown>
): Record<string, unknown> {
	if (!previous?.schema_id) return metadata;

	const next = { ...previous.metadata };
	delete next.name;
	const key = previous.identifier_field_id ?? 'name';
	if (metadata.name) next[key] = metadata.name;
	else delete next[key];
	return next;
}

/**
 * Closes the current version of a contact and inserts a successor with the
 * given (complete) fields. A contact with a schema keeps its other values: only
 * its name changes (see `renamed`). Moving a contact to another address is a new
 * version pointing at the new address.
 *
 * @returns the superseded version id (null if there was no live version) and
 *   the new version id
 */
export async function createContactVersion(
	client: PoolClient,
	orgId: string,
	entityId: string,
	fields: ContactFields,
	authoredBy: string | null,
	source: string
): Promise<{ oldVersionId: string | null; newVersionId: string }> {
	const metadata = await checkFields(client, orgId, fields);

	const previous = await client.query<PreviousContactVersion>(
		`UPDATE universe.org_contact c SET valid_to = now()
		  WHERE c.entity_id = $1 AND c.org_id = $2 AND c.valid_to IS NULL
		  RETURNING c.id, c.metadata, c.schema_id,
		            (SELECT cs.identifier_field_id FROM universe.contact_schema cs
		              WHERE cs.id = c.schema_id AND cs.org_id = c.org_id) AS identifier_field_id`,
		[entityId, orgId]
	);

	const newVersionId = await insertVersion(
		client,
		orgId,
		entityId,
		fields,
		renamed(previous.rows[0], metadata),
		authoredBy,
		source
	);
	return { oldVersionId: previous.rows[0]?.id ?? null, newVersionId };
}

/**
 * Soft-deletes a contact by closing its current version with no successor.
 *
 * @returns the closed version id, or null if the contact had no live version
 */
export async function softDeleteContact(
	client: PoolClient,
	orgId: string,
	entityId: string
): Promise<string | null> {
	const result = await client.query<{ id: string }>(
		`UPDATE universe.org_contact SET valid_to = now()
		  WHERE entity_id = $1 AND org_id = $2 AND valid_to IS NULL
		  RETURNING id`,
		[entityId, orgId]
	);
	return result.rows[0]?.id ?? null;
}

/** The live version of a contact, or null when it does not exist or was deleted. */
export async function readCurrentContact(
	client: PoolClient,
	orgId: string,
	entityId: string
): Promise<CurrentContact | null> {
	const result = await client.query<CurrentContact>(
		`SELECT id, entity_id, type, address_entity_id, metadata, photo_keys
		   FROM universe.org_contact
		  WHERE entity_id = $1 AND org_id = $2 AND valid_to IS NULL`,
		[entityId, orgId]
	);
	return result.rows[0] ?? null;
}
