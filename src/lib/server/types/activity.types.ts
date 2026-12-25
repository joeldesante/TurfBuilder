import type { ActivityEventType } from '$lib/shared/registries/activity-events.registry';

export interface RecordEventInput {
	userId?: string | null;
	orgId?: string | null;
	metadata?: Record<string, unknown>;
	/**
	 * Identifies the row the event came from, such as `session:<id>`. The
	 * backfill builds the same keys, so an event recorded live is never added a
	 * second time by a later backfill.
	 */
	sourceKey?: string;
	occurredAt?: Date;
}

export interface BackfillReport {
	/** Events inserted by this run, by type. Zero for a rerun. */
	inserted: Partial<Record<ActivityEventType, number>>;
	activeDays: number;
}
