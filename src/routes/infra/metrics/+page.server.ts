import { metricsWindowFromUrl } from '$lib/shared/schemas/metrics.schema';
import { getPlatformMetrics } from '$lib/server/services/reporting/platform-metrics.service';

export async function load({ locals, url }) {
	const { range, granularity } = metricsWindowFromUrl(url);
	return { metrics: await getPlatformMetrics(locals.user!.id, range, granularity) };
}
