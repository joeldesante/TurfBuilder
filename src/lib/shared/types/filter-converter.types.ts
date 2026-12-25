import type { SingleQuery } from '$lib/shared/types/query-builder.types';

// ---------------------------------------------------------------------------
// The form the old bucket and list pages sent. Nothing sends it any more; the
// tests use `convertBucketFilter` to build filters stored in the old format,
// which the migration still has to read (see issue #221).
// ---------------------------------------------------------------------------

export interface FilterCondition {
	filterId: string;
	qualifierId: string;
	value: string;
}

export type MatchType = 'ONE_OR_MORE' | 'ALL' | 'NONE';

export interface EntityFilterInput {
	enabled: boolean;
	matchType: MatchType;
	conditions: FilterCondition[];
}

export interface BucketFilterInput {
	people: EntityFilterInput;
	locations: EntityFilterInput;
}

// ---------------------------------------------------------------------------
// Stored format — what is persisted in universe.bucket.filter (JSONB)
// ---------------------------------------------------------------------------

export interface StoredEntityFilter {
	enabled: boolean;
	query: SingleQuery | null;
}

export interface StoredBucketFilter {
	v: 1;
	people: StoredEntityFilter;
	locations: StoredEntityFilter;
}
