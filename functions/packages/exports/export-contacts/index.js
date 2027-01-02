'use strict';

const { PutObjectCommand, S3Client } = require('@aws-sdk/client-s3');
const { Pool } = require('pg');
const { fieldColumns, headerLine, rowLine } = require('./csv');

/** Contacts read per query. */
const PAGE_SIZE = 2000;

/** A running export that has not moved for this long is taken to be dead and may be run again. */
const STALE_AFTER_SECONDS = 300;

// Created outside main so a warm function reuses the connection between calls.
let pool;
let s3;

function getPool() {
	pool ??= new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
	return pool;
}

function getS3() {
	s3 ??= new S3Client({
		endpoint: process.env.SPACES_ENDPOINT,
		region: process.env.SPACES_REGION || 'us-east-1',
		// Spaces and the local mock address buckets by path, not by subdomain.
		forcePathStyle: true,
		credentials: {
			accessKeyId: process.env.SPACES_ACCESS_KEY_ID,
			secretAccessKey: process.env.SPACES_SECRET_ACCESS_KEY
		}
	});
	return s3;
}

function fail(statusCode, message) {
	return { statusCode, body: { error: message } };
}

/** Runs one statement in its own transaction scoped to the org, the way withOrgTransaction does. */
async function inOrgTransaction(orgId, work) {
	const client = await getPool().connect();
	try {
		await client.query('BEGIN');
		await client.query("SELECT set_config('app.current_org_id', $1, true)", [orgId]);
		const result = await work(client);
		await client.query('COMMIT');
		return result;
	} catch (err) {
		await client.query('ROLLBACK').catch(() => {});
		throw err;
	} finally {
		client.release();
	}
}

// The address and identifier expressions mirror line1Sql, line2Sql and identifierSql in
// the app's contact-columns.service; change them together.
const LINE_1 = `COALESCE(NULLIF(concat_ws(' ', a.premises_number, a.thoroughfare_pre_qualifier, a.thoroughfare_name, a.thoroughfare_type, a.thoroughfare_post_qualifier), ''), a.premises_name)`;
const LINE_2 = `NULLIF(concat_ws(' ', a.unit_type, a.unit_identifier), '')`;
const IDENTIFIER = `COALESCE(
	NULLIF(c.metadata ->> cs.identifier_field_id::text, ''),
	NULLIF(concat_ws(', ', ${LINE_1}, ${LINE_2}, a.locality, a.region, a.postcode), ''),
	CASE WHEN a.coordinates IS NULL THEN NULL
	     ELSE round(ST_Y(a.coordinates)::numeric, 6)::text || ', ' || round(ST_X(a.coordinates)::numeric, 6)::text END
)`;

/**
 * The recorded contact versions in their recorded order. Each is shown at its address's
 * current version, or the last one when the address has since been retired.
 */
const PAGE_SQL = `
	SELECT c.entity_id AS id, c.schema_id, cs.schema_name, c.metadata, ${IDENTIFIER} AS identifier,
	       ${LINE_1} AS address_line_1, ${LINE_2} AS address_line_2,
	       a.locality AS city, a.region AS state_or_region, a.postcode AS postal_code,
	       a.country_code::text AS country_code,
	       ST_Y(a.coordinates) AS latitude, ST_X(a.coordinates) AS longitude
	  FROM unnest($2::uuid[]) WITH ORDINALITY AS picked(id, position)
	  JOIN universe.org_contact c ON c.id = picked.id AND c.org_id = $1
	  LEFT JOIN universe.contact_schema cs ON cs.id = c.schema_id AND cs.org_id = c.org_id
	  LEFT JOIN LATERAL (
	       SELECT * FROM universe.org_address v
	        WHERE v.entity_id = c.address_entity_id AND v.org_id = c.org_id
	        ORDER BY (v.valid_to IS NULL) DESC, v.valid_from DESC
	        LIMIT 1
	  ) a ON true
	 ORDER BY picked.position`;

/** The whole file, read a page at a time. */
async function buildFile(orgId, ids) {
	const columns = await inOrgTransaction(orgId, async (client) => {
		const fields = await client.query(
			`SELECT f.id, f.name
			   FROM universe.contact_schema_field f
			   JOIN universe.contact_schema s ON s.id = f.schema_id AND s.org_id = f.org_id
			  WHERE f.org_id = $1 AND f.schema_id IN (
			        SELECT schema_id FROM universe.org_contact WHERE org_id = $1 AND id = ANY($2::uuid[]))
			  ORDER BY s.position, s.schema_name, f.position`,
			[orgId, ids]
		);
		const loose = await client.query(
			`SELECT DISTINCT k.key
			   FROM universe.org_contact c, jsonb_object_keys(c.metadata) AS k(key)
			  WHERE c.org_id = $1 AND c.id = ANY($2::uuid[]) AND c.schema_id IS NULL
			  ORDER BY k.key`,
			[orgId, ids]
		);
		return fieldColumns(
			fields.rows,
			loose.rows.map((row) => row.key)
		);
	});

	const parts = [Buffer.from(headerLine(columns))];
	for (let start = 0; start < ids.length; start += PAGE_SIZE) {
		const page = ids.slice(start, start + PAGE_SIZE);
		const rows = await inOrgTransaction(orgId, async (client) => {
			const result = await client.query(PAGE_SQL, [orgId, page]);
			await client.query(
				`UPDATE universe.contact_export_job SET updated_at = now()
				  WHERE org_id = $1 AND status = 'running' AND contact_version_ids[1] = $2`,
				[orgId, ids[0]]
			);
			return result.rows;
		});
		parts.push(Buffer.from(rows.map((row) => rowLine(columns, row)).join('')));
	}
	return Buffer.concat(parts);
}

/**
 * Entry point. Called with { orgId, exportId }. The app creates the job row ('queued')
 * first. Logs ids and counts only, never row values.
 */
async function main(args) {
	const { orgId, exportId } = args ?? {};
	if (typeof orgId !== 'string' || typeof exportId !== 'string') {
		return fail(400, 'orgId and exportId are required');
	}

	try {
		const job = await inOrgTransaction(orgId, async (client) => {
			const claimed = await client.query(
				`UPDATE universe.contact_export_job
				    SET status = 'running', error = NULL, updated_at = now()
				  WHERE id = $1 AND org_id = $2
				    AND (status IN ('queued', 'failed')
				         OR (status = 'running' AND updated_at < now() - make_interval(secs => $3)))
				  RETURNING contact_version_ids AS ids`,
				[exportId, orgId, STALE_AFTER_SECONDS]
			);
			return claimed.rows[0];
		});
		if (!job) return fail(409, 'The export cannot be started');

		const body = await buildFile(orgId, job.ids);
		const key = `orgs/${orgId}/contact-exports/${exportId}.csv`;
		await getS3().send(
			new PutObjectCommand({
				Bucket: process.env.SPACES_BUCKET,
				Key: key,
				Body: body,
				ContentType: 'text/csv; charset=utf-8'
			})
		);
		await inOrgTransaction(orgId, (client) =>
			client.query(
				`UPDATE universe.contact_export_job
				    SET status = 'completed', storage_key = $3, finished_at = now(), updated_at = now()
				  WHERE id = $1 AND org_id = $2`,
				[exportId, orgId, key]
			)
		);
		console.log(
			JSON.stringify({ msg: 'contact export finished', orgId, exportId, rowCount: job.ids.length })
		);
		return { body: { rowCount: job.ids.length } };
	} catch (err) {
		console.error(
			JSON.stringify({ msg: 'contact export failed', orgId, exportId, error: err.name })
		);
		await inOrgTransaction(orgId, (client) =>
			client.query(
				`UPDATE universe.contact_export_job
				    SET status = 'failed', error = $3, finished_at = now(), updated_at = now()
				  WHERE id = $1 AND org_id = $2`,
				[exportId, orgId, 'The export stopped before it finished.']
			)
		).catch(() => {});
		return fail(500, 'The export failed');
	}
}

exports.main = main;
