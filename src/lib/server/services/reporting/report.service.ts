import { error } from '@sveltejs/kit';
import type { PoolClient } from 'pg';
import { withOrgTransaction } from '$lib/server/services/platform/database.service';
import { findBucketById } from '$lib/server/services/contacts/buckets.service';
import { buildFilterQuery } from '$lib/server/services/lists/filters.service';
import {
	requireActiveMembership,
	requireBucketOrg
} from '$lib/server/services/access/list-access.service';
import { abacResource } from '$lib/server/services/access/abac.service';
import { splitChoices } from '$lib/shared/utils/survey-answer.util';
import type { Granularity } from '$lib/shared/types/charts.types';
import type {
	ActivityReport,
	ChoiceReport,
	ReportMetric,
	ReportQuery,
	ReportResult,
	TextReport
} from '$lib/shared/types/reports.types';

const buckets = abacResource('bucket');
const locations = abacResource('location');
const turfs = abacResource('turf');
const surveys = abacResource('survey');
/** Survey answers. Reading a survey does not show its answers: a canvasser reads their turf's survey. */
const responses = abacResource('response');

/** Most days, weeks or months a chart over time shows, counting back from today. */
export const MAX_PERIODS = 30;
/** Most written responses sent at once. */
export const MAX_RESPONSES = 2000;

/**
 * The visits a card covers: turfs cut from the bucket's lists, narrowed by the
 * card's filters. `$1` to `$7` are the parameters `visitParams` builds.
 */
const VISITS = `
	universe.turf_location_attempt a
	JOIN universe.turf_location tl ON tl.id = a.turf_location_id AND tl.org_id = $1
	JOIN universe.turf t ON t.id = tl.turf_id AND t.org_id = $1
	JOIN universe.list l ON l.id = t.list_id AND l.org_id = $1
	JOIN auth.user u ON u.id = a.user_id
	WHERE a.org_id = $1
		AND l.bucket = $2
		AND ($3::uuid IS NULL OR l.id = $3::uuid)
		AND ($4::uuid IS NULL OR t.id = $4::uuid)
		AND ($5::uuid IS NULL OR a.user_id = $5::uuid)
		AND ($6::date IS NULL OR (a.created_at AT TIME ZONE 'UTC')::date >= $6::date)
		AND ($7::date IS NULL OR (a.created_at AT TIME ZONE 'UTC')::date <= $7::date)`;

/** The answers to a question, as `FROM` and `WHERE`; `$8` is the question. */
const ANSWERS = `universe.survey_question_response r
	JOIN ${VISITS.replace(
		'universe.turf_location_attempt a',
		'universe.turf_location_attempt a ON a.id = r.turf_location_attempt_id AND a.org_id = $1'
	)}
		AND r.org_id = $1
		AND r.survey_question_id = $8
		AND r.response_value <> ''`;

function visitParams(orgId: string, bucketId: string, query: ReportQuery) {
	return [
		orgId,
		bucketId,
		query.listId ?? null,
		query.turfId ?? null,
		query.canvasserId ?? null,
		query.from ?? null,
		query.to ?? null
	];
}

/** The first day of the period a visit falls in, in SQL; `interval` is the parameter holding it. */
function periodOf(interval: string) {
	return `to_char(date_trunc(${interval}, a.created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD')`;
}

/**
 * The start of every period from `first` to the one holding `last` (today when
 * not given), so that a quiet day shows as a gap rather than being left out. At
 * most MAX_PERIODS, newest kept.
 */
function periodsSince(
	first: string | undefined,
	interval: Granularity,
	last?: string | null
): string[] {
	if (!first) return [];
	const date = last ? new Date(`${last}T00:00:00Z`) : new Date();
	date.setUTCHours(0, 0, 0, 0);
	if (interval === 'month') date.setUTCDate(1);
	if (interval === 'week') date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));

	const periods: string[] = [];
	while (periods.length < MAX_PERIODS && date.toISOString().slice(0, 10) >= first) {
		periods.unshift(date.toISOString().slice(0, 10));
		if (interval === 'month') date.setUTCMonth(date.getUTCMonth() - 1);
		else date.setUTCDate(date.getUTCDate() - (interval === 'week' ? 7 : 1));
	}
	return periods;
}

/**
 * The data behind one report card. 404 when the bucket is in none of the
 * caller's orgs or they may not read it, or the question is not in the bucket.
 * Answers need `response:read`, canvassing numbers need `turf:read`, and
 * coverage also needs `location:read`, each in this bucket.
 */
export async function getReport(
	userId: string,
	bucketId: string,
	query: ReportQuery
): Promise<ReportResult> {
	const orgId = await requireBucketOrg(userId, bucketId);
	await requireActiveMembership(userId, orgId);
	await buckets.require(userId, orgId, bucketId, 'read');

	const inBucket = { bucket_id: bucketId };
	const seesTurfs = await turfs.can(userId, orgId, null, 'read', inBucket);

	if ('metric' in query.subject) {
		const { metric } = query.subject;
		await turfs.require(userId, orgId, null, 'read', inBucket);
		if (metric === 'coverage') await locations.require(userId, orgId, null, 'read', inBucket);

		return withOrgTransaction(orgId, async (client) => ({
			report: await activityReport(client, orgId, bucketId, metric, query),
			canvassers: await listCanvassers(client, orgId, bucketId)
		}));
	}

	const { questionId } = query.subject;
	await responses.require(userId, orgId, null, 'read', inBucket);
	const question = await withOrgTransaction(orgId, async (client) => {
		const result = await client.query<{
			survey_id: string;
			question_type: string;
			choices: string[];
		}>(
			`SELECT q.survey_id, q.question_type, q.choices
			 FROM universe.survey_question q
			 JOIN universe.survey s ON s.id = q.survey_id AND s.org_id = q.org_id
			 WHERE q.id = $1 AND q.org_id = $2 AND s.bucket_id = $3`,
			[questionId, orgId, bucketId]
		);
		return result.rows[0];
	});
	if (!question) throw error(404, 'Question not found.');
	// Answers are hidden from anyone the survey is.
	await surveys.require(userId, orgId, question.survey_id, 'read');

	return withOrgTransaction(orgId, async (client) => ({
		report:
			question.question_type === 'text'
				? await textReport(client, orgId, bucketId, questionId, query)
				: await choiceReport(client, orgId, bucketId, questionId, question, query),
		canvassers: seesTurfs ? await listCanvassers(client, orgId, bucketId) : []
	}));
}

async function listCanvassers(client: PoolClient, orgId: string, bucketId: string) {
	const result = await client.query<{ id: string; name: string }>(
		`SELECT DISTINCT u.id, COALESCE(u.username, u.name) AS name
		 FROM ${VISITS}
		 ORDER BY name`,
		visitParams(orgId, bucketId, {
			subject: { metric: 'doors' },
			interval: 'day'
		})
	);
	return result.rows;
}

async function choiceReport(
	client: PoolClient,
	orgId: string,
	bucketId: string,
	questionId: string,
	question: { question_type: string; choices: string[] },
	query: ReportQuery
): Promise<ChoiceReport> {
	const result = await client.query<{ value: string; period: string; count: string }>(
		`SELECT r.response_value AS value, ${periodOf('$9')} AS period, count(*) AS count
		 FROM ${ANSWERS}
		 GROUP BY 1, 2
		 ORDER BY 2`,
		[...visitParams(orgId, bucketId, query), questionId, query.interval]
	);

	const multiple = question.question_type === 'check';
	const picked = result.rows.map((row) => ({
		period: row.period,
		count: Number(row.count),
		// A multiple select stores its picks as one value.
		answers: multiple ? splitChoices(row.value) : [row.value]
	}));
	const answers = [...new Set([...question.choices, ...picked.flatMap((row) => row.answers)])];

	const tally = (rows: typeof picked) => ({
		respondents: rows.reduce((sum, row) => sum + row.count, 0),
		counts: answers.map((answer) =>
			rows.reduce((sum, row) => sum + (row.answers.includes(answer) ? row.count : 0), 0)
		)
	});

	return {
		kind: 'choices',
		multiple,
		answers,
		...tally(picked),
		periods: periodsSince(picked[0]?.period, query.interval, query.to).map((date) => ({
			date,
			...tally(picked.filter((row) => row.period === date))
		}))
	};
}

async function textReport(
	client: PoolClient,
	orgId: string,
	bucketId: string,
	questionId: string,
	query: ReportQuery
): Promise<TextReport> {
	const result = await client.query<{
		response: string;
		canvasser: string;
		date: string;
		total: string;
	}>(
		`SELECT r.response_value AS response, COALESCE(u.username, u.name) AS canvasser,
		        to_char(a.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS date,
		        count(*) OVER () AS total
		 FROM ${ANSWERS}
		 ORDER BY a.created_at DESC
		 LIMIT $9`,
		[...visitParams(orgId, bucketId, query), questionId, MAX_RESPONSES]
	);

	return {
		kind: 'text',
		total: Number(result.rows[0]?.total ?? 0),
		responses: result.rows.map(({ response, canvasser, date }) => ({ response, canvasser, date }))
	};
}

async function activityReport(
	client: PoolClient,
	orgId: string,
	bucketId: string,
	metric: ReportMetric,
	query: ReportQuery
): Promise<ActivityReport> {
	if (metric === 'coverage') return coverageReport(client, orgId, bucketId, query);

	const result = await client.query<{ period: string; doors: string; contacts: string }>(
		`SELECT ${periodOf('$8')} AS period, count(*) AS doors,
		        count(*) FILTER (WHERE a.contact_made) AS contacts
		 FROM ${VISITS}
		 GROUP BY 1
		 ORDER BY 1`,
		[...visitParams(orgId, bucketId, query), query.interval]
	);

	const value = (doors: number, contacts: number) => {
		if (metric === 'doors') return doors;
		if (metric === 'contacts') return contacts;
		return doors ? contacts / doors : 0;
	};
	const sum = (column: 'doors' | 'contacts') =>
		result.rows.reduce((total, row) => total + Number(row[column]), 0);
	const byPeriod = new Map(result.rows.map((row) => [row.period, row]));

	return {
		kind: 'activity',
		total: value(sum('doors'), sum('contacts')),
		periods: periodsSince(result.rows[0]?.period, query.interval, query.to).map((date) => {
			const row = byPeriod.get(date);
			return { date, value: value(Number(row?.doors ?? 0), Number(row?.contacts ?? 0)) };
		})
	};
}

/**
 * The share of locations visited by the end of each period. It is a share of the
 * turf's doors, else the list's entries, else everything the bucket matches now.
 */
async function coverageReport(
	client: PoolClient,
	orgId: string,
	bucketId: string,
	query: ReportQuery
): Promise<ActivityReport> {
	let scope: string;
	let scopeParams: unknown[];

	if (query.turfId) {
		scope = `SELECT c.entity_id FROM universe.turf_location tl
			JOIN universe.org_contact c ON c.id = tl.contact_id AND c.org_id = tl.org_id
			WHERE tl.turf_id = $1 AND tl.org_id = $2`;
		scopeParams = [query.turfId, orgId];
	} else if (query.listId) {
		scope = `SELECT c.entity_id FROM universe.list_entry e
			JOIN universe.list l ON l.id = e.list_id AND l.org_id = $2
			JOIN universe.org_contact c ON c.id = e.record_id AND c.org_id = $2
			WHERE e.list_id = $1 AND e.record_source = 'org_contact'`;
		scopeParams = [query.listId, orgId];
	} else {
		const bucket = await findBucketById(client, orgId, bucketId);
		const group = bucket?.filters.locations;
		if (!group) return { kind: 'activity', total: 0, periods: [] };
		const built = buildFilterQuery('locations', group, { orgId, columns: ['entity_id'] });
		scope = built.sql;
		scopeParams = built.params;
	}

	const total = await client.query<{ total: string }>(
		`SELECT count(DISTINCT entity_id) AS total FROM (${scope}) s`,
		scopeParams
	);

	// The visit's parameters come first, so the scope's are renumbered after them.
	const params = [...visitParams(orgId, bucketId, query), query.interval];
	const shifted = scope.replace(/\$(\d+)/g, (_, n) => `$${Number(n) + params.length}`);
	const firsts = await client.query<{ period: string; visited: string }>(
		`SELECT period, count(*) AS visited FROM (
			SELECT c.entity_id, min(${periodOf('$8')}) AS period
			FROM ${VISITS.replace(
				'WHERE a.org_id = $1',
				'JOIN universe.org_contact c ON c.id = tl.contact_id AND c.org_id = $1 WHERE a.org_id = $1'
			)}
				AND c.entity_id IN (SELECT entity_id FROM (${shifted}) s)
			GROUP BY c.entity_id
		 ) first_visit
		 GROUP BY period
		 ORDER BY period`,
		[...params, ...scopeParams]
	);

	const doors = Number(total.rows[0]?.total ?? 0);
	const share = (visited: number) => (doors ? visited / doors : 0);
	const visitedBy = (date: string) =>
		firsts.rows
			.filter((row) => row.period <= date)
			.reduce((sum, row) => sum + Number(row.visited), 0);

	return {
		kind: 'activity',
		total: share(visitedBy('9999')),
		periods: periodsSince(firsts.rows[0]?.period, query.interval, query.to).map((date) => ({
			date,
			value: share(visitedBy(date))
		}))
	};
}
