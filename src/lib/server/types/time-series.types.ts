import type { PoolClient } from 'pg';
import type { POOL } from '$lib/server/services/platform/database.service';
import type { TIME_SERIES_SOURCES } from '$lib/server/services/reporting/time-series.service';
import type { Granularity } from '$lib/shared/types/charts.types';

export type Db = PoolClient | typeof POOL;

/**
 * What can be counted over time. Each source names its table, its timestamp,
 * the column that scopes it to an org, and the columns callers may filter on.
 * Nothing here comes from input, so the SQL built from it is safe; values are
 * always parameters.
 *
 * Platform tables (activity_event, auth.*) can be counted with POOL across
 * every org. Universe tables are behind org RLS: count them inside
 * withOrgTransaction with `orgId` set.
 */
/**
 * A column callers may filter on, with its type. The parameter is cast to that
 * type rather than the column to text, so the column's index still applies.
 */
export interface Filter {
	expr: string;
	type: 'text' | 'uuid' | 'boolean';
}

export type TimeSeriesSource = keyof typeof TIME_SERIES_SOURCES;

export interface TimeSeriesQuery<S extends TimeSeriesSource> {
	source: S;
	/** First instant counted (inclusive). */
	from: Date;
	/** Last instant counted (inclusive); now when omitted. */
	to?: Date;
	granularity: Granularity;
	/** Scope to one org. Required for universe sources, which RLS hides otherwise. */
	orgId?: string;
	/** Equality filters on the source's allow-listed columns. */
	where?: Partial<
		Record<keyof (typeof TIME_SERIES_SOURCES)[S]['filters'], string | boolean | number>
	>;
	/** Count distinct values of an allow-listed column instead of rows. */
	distinct?: keyof (typeof TIME_SERIES_SOURCES)[S]['distinct'];
}
