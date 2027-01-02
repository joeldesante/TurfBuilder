import type { BucketFilters } from '$lib/shared/types/filters.types';

export interface BucketInput {
	name: string;
	slug: string;
	filters: BucketFilters;
}

export interface Bucket {
	id: string;
	org_id: string;
	name: string;
	slug: string;
	/** What the bucket selects, or null for a bucket made before the filter editor whose old filter cannot be converted. */
	filters: BucketFilters | null;
	created_at: string;
}

/** A bucket row as stored, with both the old and the new filter column. */
export interface BucketRow extends Omit<Bucket, 'filters'> {
	filter: unknown;
	filters: unknown;
}

// ---------------------------------------------------------------------------
// A bucket's filters
//
// They live in `universe.bucket.filters` as the filter editor's document.
// Buckets made before that column existed only have the old compiled query in
// `filter`; those are converted the first time they are read, and the result
// is saved so it happens once. Everything that needs a bucket's filters goes
// through `resolveBucketFilters`, so that nothing reads the old column
// directly. That is what lets the old column be dropped once every bucket has
// been converted (see issue #221).
// ---------------------------------------------------------------------------

/** The columns `resolveBucketFilters` needs from a bucket row. */
export interface BucketFiltersRow {
	id: string;
	filter: unknown;
	filters: unknown;
}

export interface ConversionReport {
	/** Buckets converted by this run. */
	converted: number;
	/** Buckets that already had filters. */
	alreadyDone: number;
	/** Buckets that could not be converted, and why. They keep working only through their old filter. */
	failed: { orgId: string; bucketId: string; slug: string; reason: string }[];
}

// ---------------------------------------------------------------------------
// Finding buckets, for pages and layouts
// ---------------------------------------------------------------------------

export type FoundBucket = { id: string; name: string; slug: string; filters: BucketFilters };

/** A bucket as the pages inside it see it: `filters` is null, with the reason, when its old filter cannot be converted. */
export type BucketForPage =
	| (FoundBucket & { problem: null })
	| (Omit<FoundBucket, 'filters'> & { filters: null; problem: string });
