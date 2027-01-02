import { api, ApiError } from './api';
import type { ContactSelection } from '$lib/shared/types/contact-selection.types';
import type { ContactExport } from '$lib/shared/types/contact-exports.types';

const POLL_INTERVAL_MS = 2000;
/** Long enough for a Job to be scheduled and to write a large file. */
const POLL_TIMEOUT_MS = 5 * 60_000;

/**
 * Starts a CSV export of the selected contacts, waits for the file, and downloads
 * it. Throws `ApiError` with a message safe to show.
 */
export async function downloadContacts(orgId: string, selection: ContactSelection): Promise<void> {
	let job = await api<ContactExport>(`/organizations/${orgId}/contact-exports`, {
		method: 'POST',
		body: selection
	});

	const deadline = Date.now() + POLL_TIMEOUT_MS;
	while (job.status === 'queued' || job.status === 'running') {
		if (Date.now() > deadline) {
			throw new ApiError('The download is taking too long. Try again shortly.', 0);
		}
		await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
		job = await api<ContactExport>(`/contact-exports/${job.id}`);
	}

	if (job.status === 'failed' || !job.url) {
		throw new ApiError(job.error ?? 'The download could not be prepared.', 0);
	}
	// The link is served as an attachment, so this downloads without leaving the page.
	window.location.assign(job.url);
}
