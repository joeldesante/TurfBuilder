import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireUser } from '$lib/server/services/access/list-access.service';
import { parseBody, parseTemplateKey } from '$lib/server/utils/request.util';
import { emailTemplateBodySchema } from '$lib/shared/schemas/email-templates.schema';
import { getEmailTemplate, updateEmailTemplate } from '$lib/server/services/platform/email-templates.service';

/**
 * One email template with its subject, body, variables, and sample values.
 *
 * @auth system grant of `email_template:read`
 * @returns `EmailTemplateDetail`. 400 for a malformed key, 403 without the grant, 404 for an unknown template
 */
export const GET: RequestHandler = async ({ params, locals }) => {
	const userId = requireUser(locals);
	return json(await getEmailTemplate(userId, parseTemplateKey(params.template_key)));
};

/**
 * Replaces a template's subject and body.
 *
 * @auth system grant of `email_template:update`
 * @body subject {string} - The subject line, with optional {{variables}}
 * @body htmlBody {string} - The HTML body, with optional {{variables}}
 * @returns the saved `EmailTemplateDetail`. 400 for an invalid body, 403 without the grant, 404 for an unknown template
 */
export const PUT: RequestHandler = async ({ params, locals, request }) => {
	const userId = requireUser(locals);
	const key = parseTemplateKey(params.template_key);
	return json(await updateEmailTemplate(userId, key, await parseBody(request, emailTemplateBodySchema)));
};
