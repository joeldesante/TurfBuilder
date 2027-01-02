export type ContactExportStatus = 'queued' | 'running' | 'completed' | 'failed';

/** One CSV download of selected contacts, as the browser polls it. */
export interface ContactExport {
	id: string;
	status: ContactExportStatus;
	/** Contacts in the file. */
	row_count: number;
	/** A message safe to show a person, set when the run failed. */
	error: string | null;
	/** A short-lived download link, only on a completed export that is read on its own. */
	url: string | null;
}
