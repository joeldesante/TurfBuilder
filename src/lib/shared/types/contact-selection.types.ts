import type { z } from 'zod';
import type { contactSelectionSchema } from '$lib/shared/schemas/contact-selection.schema';

export type ContactSelection = z.infer<typeof contactSelectionSchema>;
