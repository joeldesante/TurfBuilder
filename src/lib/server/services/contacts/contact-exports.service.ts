import { error } from '@sveltejs/kit';
import { withOrgTransaction } from '$lib/server/services/platform/database.service';
import {
	requireActiveMembership,
	requireContactExportOrg
} from '$lib/server/services/access/list-access.service';
import { abacResource } from '$lib/server/services/access/abac.service';
import { CONTACT_FROM } from '$lib/server/services/contacts/contact-schemas.service';
import { selectionWhere } from '$lib/server/services/contacts/contact-bulk.service';
import {
	FunctionsNotConfiguredError,
	invokeFunction
} from '$lib/server/services/extensions/functions.service';
import {
	isStorageConfigured,
	presignContactExportDownload
} from '$lib/server/services/platform/storage.service';
import { logger } from '$lib/server/utils/logger.util';
import type { ContactSelection } from '$lib/shared/types/contact-selection.types';
import type { ContactExport, ContactExportStatus } from '$lib/shared/types/contact-exports.types';

const contacts = abacResource('contact');

const COLUMNS = `id, status, cardinality(contact_version_ids) AS row_count, error`;

/**
 * Starts a CSV download of the selected contacts. This request only records which
 * contacts were selected; the export function writes the file, so a large export
 * does not load this server. 404 unless the caller is a member, 403 without
 * `contact.read`, 503 when storage or functions are not set up.
 */
export async function startContactExport(
	userId: string,
	orgId: string,
	selection: ContactSelection
): Promise<ContactExport> {
	await requireActiveMembership(userId, orgId);
	await contacts.require(userId, orgId, null, 'read');
	if (!(await isStorageConfigured())) {
		throw error(503, 'Downloads are not set up on this server yet.');
	}

	const job = await withOrgTransaction(orgId, async (client) => {
		const { where, params, param } = selectionWhere(orgId, selection);
		const created = await client.query<Omit<ContactExport, 'url'>>(
			`INSERT INTO universe.contact_export_job (org_id, created_by, contact_version_ids)
			 SELECT ${param(orgId)}::uuid, ${param(userId)}::uuid,
			        ARRAY(SELECT c.id ${CONTACT_FROM} WHERE ${where} ORDER BY c.valid_from DESC, c.id)
			 RETURNING ${COLUMNS}`,
			params
		);
		return created.rows[0];
	});

	// The transaction above is committed, so the job exists before the function runs.
	try {
		await invokeFunction('export-contacts', { orgId, exportId: job.id });
	} catch (err) {
		logger.error(
			{ err, organizationId: orgId, exportId: job.id },
			'The contact export function could not be started; the export is marked failed'
		);
		const message =
			err instanceof FunctionsNotConfiguredError
				? 'Downloads are not set up on this server yet.'
				: 'The download could not be started. Try again shortly.';
		await withOrgTransaction(orgId, (client) =>
			client.query(
				`UPDATE universe.contact_export_job
				 SET status = 'failed', error = $3, finished_at = now(), updated_at = now()
				 WHERE id = $1 AND org_id = $2 AND status = 'queued'`,
				[job.id, orgId, message]
			)
		);
		throw error(503, message);
	}

	return { ...job, url: null };
}

/**
 * One export, with a download link once it is completed. 404 when it is in none
 * of the caller's organizations, 403 without `contact.read`.
 */
export async function getContactExport(userId: string, exportId: string): Promise<ContactExport> {
	const orgId = await requireContactExportOrg(userId, exportId);
	await requireActiveMembership(userId, orgId);
	await contacts.require(userId, orgId, null, 'read');

	const row = await withOrgTransaction(orgId, async (client) => {
		const result = await client.query<{
			id: string;
			status: ContactExportStatus;
			row_count: number;
			error: string | null;
			storage_key: string | null;
			created_at: Date;
		}>(
			`SELECT ${COLUMNS}, storage_key, created_at
			 FROM universe.contact_export_job WHERE id = $1 AND org_id = $2`,
			[exportId, orgId]
		);
		return result.rows[0];
	});
	if (!row) throw error(404, 'Export not found');

	const { storage_key, created_at, ...job } = row;
	const date = created_at.toISOString().slice(0, 10);
	const url =
		job.status === 'completed' && storage_key
			? await presignContactExportDownload(storage_key, `contacts-${date}.csv`)
			: null;
	return { ...job, url };
}
