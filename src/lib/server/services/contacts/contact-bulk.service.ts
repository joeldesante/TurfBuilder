import type { PoolClient } from 'pg';
import { withOrgTransaction } from '$lib/server/services/platform/database.service';
import { requireActiveMembership } from '$lib/server/services/access/list-access.service';
import { abacResource } from '$lib/server/services/access/abac.service';
import { CONTACT_FROM, contactWhere } from '$lib/server/services/contacts/contact-schemas.service';
import { logger } from '$lib/server/utils/logger.util';
import type { ContactSelection } from '$lib/shared/types/contact-selection.types';

const contacts = abacResource('contact');

/** The WHERE clause for a selection, over `CONTACT_FROM`. Internal to services. @abac-public builds SQL; reads nothing */
export function selectionWhere(orgId: string, selection: ContactSelection) {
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
