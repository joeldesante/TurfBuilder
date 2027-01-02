import type { FilterEntity, FilterGroup } from '$lib/shared/types/filters.types';

export interface List {
	id: string;
	name: string;
	bucket: string;
	entity_type: 'people' | 'locations';
	expires_at: string;
	created_at: string;
	/** How many records the list holds. */
	entry_count: number;
}

export interface PersonEntry {
	record_id: string;
	record_source: string;
	entity_id: string;
	first_name: string | null;
	last_name: string | null;
	email: string | null;
	phone: string | null;
}

export interface LocationEntry {
	record_id: string;
	record_source: string;
	entity_id: string;
	name: string | null;
	address_line_1: string | null;
	city: string | null;
	state_or_region: string | null;
	postal_code: string | null;
}

export type ListEntry = PersonEntry | LocationEntry;

export interface CreateListInput {
	name: string;
	entity_type: FilterEntity;
	expires_at: string;
	/** What the list narrows its bucket down to, as the filter editor writes it. None takes the whole bucket. */
	filters?: FilterGroup;
}

export interface BucketList {
	id: string;
	name: string;
	entity_type: 'people' | 'locations';
	expires_at: string;
	created_at: string;
	bucket_id: string;
}

export interface ListTurfSummary {
	id: string;
	code: string;
	expires_at: string;
	created_at: string;
	author: string;
	survey_name: string | null;
	/** Doors on the turf. */
	location_count: string;
	/** Doors visited at least once. */
	attempted_count: string;
}

export interface ListDetail {
	list: Omit<BucketList, 'bucket_id'>;
	entries: ListEntry[];
	entryCount: number;
	page: number;
	pageSize: number;
	turfs: ListTurfSummary[];
	/** Whether a generated PDF of the list is ready. */
	hasPdf: boolean;
}
