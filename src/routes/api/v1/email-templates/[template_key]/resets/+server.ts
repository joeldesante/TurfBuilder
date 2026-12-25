import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireUser } from '$lib/server/services/access/list-access.service';
import { parseTemplateKey } from '$lib/server/utils/request.util';
import { resetEmailTemplate } from '$lib/server/services/platform/email-templates.service';

/**
 * Puts the template back to the text the app shipped with.
 *
 * @auth system grant of `email_template:update`
 * @returns the restored `EmailTemplateDetail`. 400 for a malformed key, 403 without the grant, 404 for an unknown template or one with no default
 */
export const POST: RequestHandler = async ({ params, locals }) => {
	const userId = requireUser(locals);
	return json(await resetEmailTemplate(userId, parseTemplateKey(params.template_key)));
};
