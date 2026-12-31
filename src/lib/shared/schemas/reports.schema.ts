import { z } from 'zod';

const id = z.string().uuid('Invalid id.').optional();
const day = z.iso.date('Dates must be in YYYY-MM-DD format.').optional();

/** The query string of `GET /api/v1/buckets/[bucket_id]/report`. */
export const reportQuerySchema = z
	.object({
		question: id,
		metric: z.enum(['doors', 'contacts', 'contact-rate', 'coverage']).optional(),
		from: day,
		to: day,
		interval: z.enum(['day', 'week', 'month']).default('day'),
		list: id,
		turf: id,
		canvasser: id
	})
	.refine((query) => !query.question !== !query.metric, 'Ask for a question or a metric.')
	.refine(
		(query) => !query.from || !query.to || query.from <= query.to,
		'The start date must not be after the end date.'
	);
