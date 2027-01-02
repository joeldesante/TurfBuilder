import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireUser } from '$lib/server/services/access/list-access.service';
import { listEmailTemplates } from '$lib/server/services/platform/email-templates.service';

/**
 * Every email template the app sends, without bodies.
 *
 * @auth system grant of `email_template:read`
 * @returns `EmailTemplateSummary[]`. 401 when signed out, 403 without the grant
 */
export const GET: RequestHandler = async ({ locals }) => {
	return json(await listEmailTemplates(requireUser(locals)));
};
