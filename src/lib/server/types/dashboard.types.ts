import type { BucketFilters } from '$lib/shared/types/filters.types';

export type DashboardBucket = { id: string; filters: BucketFilters } | null;
