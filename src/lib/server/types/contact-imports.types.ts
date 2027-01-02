import type { z } from 'zod';
import type {
	CompleteContactImportSchema,
	ContactImportUploadSchema
} from '$lib/server/services/contacts/contact-imports.service';

export type ContactImportUpload = z.infer<typeof ContactImportUploadSchema>;

export type CompleteContactImport = z.infer<typeof CompleteContactImportSchema>;

export interface ImportRow {
	id: string;
	file_name: string;
	size_bytes: number;
	row_count: number | null;
	created_at: Date;
	expires_at: Date;
	preserved: boolean;
}
