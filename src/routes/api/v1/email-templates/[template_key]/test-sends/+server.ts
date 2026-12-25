import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireUser } from '$lib/server/services/access/list-access.service';
import { parseBody, parseTemplateKey } from '$lib/server/utils/request.util';
import { testSendSchema } from '$lib/shared/schemas/email-templates.schema';
import { sendTemplateTest } from '$lib/server/services/platform/email-templates.service';
import { analytics } from '$lib/server/services/platform/analytics/analytics.service';

/**
 * Emails the template, filled with sample values, to the signed-in admin. Unsaved text can be sent by passing it.
 *
 * @auth system grant of `email_template:update`
 * @body subject {string} - Optional subject to send instead of the saved one
 * @body htmlBody {string} - Optional body to send instead of the saved one
 * @returns `{ to }`. 400 for an invalid body, 403 without the grant, 404 for an unknown template, 409 when mail is not set up, 502 when the mail server refuses it
 */
export const POST: RequestHandler = async ({ params, locals, request }) => {
	const userId = requireUser(locals);
	const key = parseTemplateKey(params.template_key);
	const result = await sendTemplateTest(userId, key, await parseBody(request, testSendSchema));
	analytics.capture(userId, 'email_template_test_sent', { template_key: key });
	return json(result);
};
