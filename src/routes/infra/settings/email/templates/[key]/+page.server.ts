import { parseTemplateKey } from '$lib/server/utils/request.util';
import { getEmailTemplate } from '$lib/server/services/platform/email-templates.service';

export async function load({ locals, params }) {
	return { template: await getEmailTemplate(locals.user!.id, parseTemplateKey(params.key)) };
}
