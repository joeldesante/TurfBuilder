import { error } from '@sveltejs/kit';
import { withOrgTransaction } from '$lib/server/services/platform/database.service';
import {
	requireBucketOrg,
	requireScriptOrg
} from '$lib/server/services/access/list-access.service';
import type { CreateScriptInput, UpdateScriptInput } from '$lib/shared/schemas/scripts.schema';
import type { Script, ScriptSummary } from '$lib/shared/types/scripts.types';
import { abacResource } from '$lib/server/services/access/abac.service';

const scripts = abacResource('script');

// The table names the bucket column `bucket`; callers see `bucket_id`.
const SUMMARY_COLUMNS = 'id, bucket AS bucket_id, name, updated_at';
const SCRIPT_COLUMNS = `${SUMMARY_COLUMNS}, contents`;

/** The scripts in a bucket, most recently changed first. 404 when it is in none of the caller's orgs. */
export async function listBucketScripts(
	userId: string,
	bucketId: string
): Promise<ScriptSummary[]> {
	const orgId = await requireBucketOrg(userId, bucketId);
	await scripts.require(userId, orgId, null, 'read', { bucket_id: bucketId });

	return withOrgTransaction(orgId, async (client) => {
		const result = await client.query<ScriptSummary>(
			`SELECT ${SUMMARY_COLUMNS}
			 FROM universe.script
			 WHERE bucket = $1 AND org_id = $2
			 ORDER BY updated_at DESC, id`,
			[bucketId, orgId]
		);
		return result.rows;
	});
}

/**
 * Creates a script in a bucket, empty unless contents are given. The creator
 * gets no grant of their own on it: what they may do with it comes from their
 * roles. 404 when the bucket is in none of the
 * caller's orgs.
 */
export async function createScript(
	userId: string,
	bucketId: string,
	input: CreateScriptInput
): Promise<Script> {
	const orgId = await requireBucketOrg(userId, bucketId);
	await scripts.require(userId, orgId, null, 'create', { bucket_id: bucketId });

	return withOrgTransaction(orgId, async (client) => {
		const result = await client.query<Script>(
			`INSERT INTO universe.script (name, contents, bucket, org_id)
			 VALUES ($1, $2, $3, $4)
			 RETURNING ${SCRIPT_COLUMNS}`,
			[input.name, input.contents ?? '', bucketId, orgId]
		);
		const script = result.rows[0];
		return script;
	});
}

/** One script with its text. 404 when it is in none of the caller's orgs. */
export async function getScript(userId: string, scriptId: string): Promise<Script> {
	const orgId = await requireScriptOrg(userId, scriptId);
	await scripts.require(userId, orgId, scriptId, 'read');

	return withOrgTransaction(orgId, async (client) => {
		const result = await client.query<Script>(
			`SELECT ${SCRIPT_COLUMNS} FROM universe.script WHERE id = $1 AND org_id = $2`,
			[scriptId, orgId]
		);
		if (result.rowCount === 0) throw error(404, 'Script not found');
		return result.rows[0];
	});
}

/** Updates the given fields of a script and leaves the rest as they are. */
export async function updateScript(
	userId: string,
	scriptId: string,
	input: UpdateScriptInput
): Promise<Script> {
	const orgId = await requireScriptOrg(userId, scriptId);
	await scripts.require(userId, orgId, scriptId, 'update');

	return withOrgTransaction(orgId, async (client) => {
		const result = await client.query<Script>(
			`UPDATE universe.script
			 SET name = COALESCE($3, name),
			     contents = COALESCE($4, contents),
			     updated_at = now()
			 WHERE id = $1 AND org_id = $2
			 RETURNING ${SCRIPT_COLUMNS}`,
			[scriptId, orgId, input.name ?? null, input.contents ?? null]
		);
		if (result.rowCount === 0) throw error(404, 'Script not found');
		return result.rows[0];
	});
}
