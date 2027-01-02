import type { z } from 'zod';
import type { StartContactImportJobSchema } from '$lib/server/services/contacts/contact-import-jobs.service';
import type { ContactImportJobStatus } from '$lib/shared/types/contact-imports.types';

export type StartContactImportJob = z.infer<typeof StartContactImportJobSchema>;

export interface JobRow {
	id: string;
	file_id: string;
	file_name: string;
	status: ContactImportJobStatus;
	rows_total: number | null;
	rows_processed: number;
	rows_skipped: number;
	rows_duplicate: number;
	rows_updated: number;
	error: string | null;
	created_at: Date;
	started_at: Date | null;
	updated_at: Date;
	finished_at: Date | null;
}
