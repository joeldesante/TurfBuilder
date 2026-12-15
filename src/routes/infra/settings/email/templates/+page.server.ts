import { listEmailTemplates } from '$lib/server/services/platform/email-templates.service';

export async function load({ locals }) {
	return { templates: await listEmailTemplates(locals.user!.id) };
}
