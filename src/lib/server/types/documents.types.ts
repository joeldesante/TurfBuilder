export type DocumentStatus = 'pending' | 'ready' | 'failed';

export interface DocumentSummary {
	id: string;
	list_id: string;
	status: DocumentStatus;
	error: string | null;
	created_at: string;
	completed_at: string | null;
}

export interface DocumentDetail extends DocumentSummary {
	/** Presigned link, set only when the document is ready. */
	download_url: string | null;
}

export interface CreatedDocument {
	id: string;
	list_id: string;
	status: DocumentStatus;
	created_at: string;
}
