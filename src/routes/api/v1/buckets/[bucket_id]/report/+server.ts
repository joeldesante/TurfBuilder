import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { parseId, requireUser } from '$lib/server/services/access/list-access.service';
import { getReport } from '$lib/server/services/reporting/report.service';
import { reportQuerySchema } from '$lib/shared/schemas/reports.schema';

/**
 * The data behind one report card: the answers to a survey question, or a
 * canvassing number, on the bucket's turfs.
 *
 * @auth staff with `response:read` for a question, or `turf:read` for a metric, in the bucket
 * @query question {uuid} - A survey question in the bucket. Give this or `metric`
 * @query metric {'doors'|'contacts'|'contact-rate'|'coverage'} - A canvassing number
 * @query from {YYYY-MM-DD} - Optional. The first day to count
 * @query to {YYYY-MM-DD} - Optional. The last day to count
 * @query interval {'day'|'week'|'month'} - Optional. The period for numbers over time. Default day
 * @query list {uuid} - Optional. Only turfs cut from this list
 * @query turf {uuid} - Optional. Only this turf
 * @query canvasser {uuid} - Optional. Only visits by this user
 * @returns `{ report, canvassers }`. 400 for an invalid id or query, 401 when signed out, 403 without the permission, 404 when the bucket or question is not the caller's to see
 */
export const GET: RequestHandler = async ({ params, locals, url }) => {
	const userId = requireUser(locals);
	const bucketId = parseId(params.bucket_id, 'bucket');

	const parsed = reportQuerySchema.safeParse(Object.fromEntries(url.searchParams));
	if (!parsed.success) throw error(400, parsed.error.issues[0].message);
	const { question, metric, from, to, interval, list, turf, canvasser } = parsed.data;

	return json(
		await getReport(userId, bucketId, {
			subject: question ? { questionId: question } : { metric: metric! },
			from,
			to,
			interval,
			listId: list,
			turfId: turf,
			canvasserId: canvasser
		})
	);
};
