import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireUser } from '$lib/server/services/access/list-access.service';
import { sendTestMail } from '$lib/server/services/platform/system-tests.service';

/**
 * Sends a short test email to the signed-in admin, to prove outgoing mail works.
 *
 * @auth system grant of `system_setting:update`
 * @returns `{ to }`. 403 without the grant, 409 when mail is not set up, 502 when the mail server refuses it
 */
export const POST: RequestHandler = async ({ locals }) => {
	return json(await sendTestMail(requireUser(locals)));
};
