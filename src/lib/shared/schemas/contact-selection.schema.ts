import { z } from 'zod';
import { filterGroupSchema } from './filters.schema';

/** The most contacts that can be named one by one. "All matching" has no limit. */
export const MAX_SELECTED_IDS = 10_000;

const ids = z.array(z.uuid()).max(MAX_SELECTED_IDS, 'Too many contacts are selected one by one');

/**
 * Which contacts a bulk action is for: the ones named, or every contact the list
 * shows for a tab, search and filters, less the ones unticked. Ids are contact
 * entity ids.
 */
export const contactSelectionSchema = z.discriminatedUnion('all', [
	z.object({ all: z.literal(false), ids: ids.min(1, 'No contacts are selected') }),
	z.object({
		all: z.literal(true),
		schemaId: z.uuid().nullable(),
		search: z.string(),
		filters: filterGroupSchema.nullable(),
		excludedIds: ids
	})
]);
