import { abacSystemResource } from '$lib/server/services/access/abac.service';
import { getExternalLinks } from '$lib/server/services/platform/system-settings.service';
import { buildInfraNav, type InfraNavGroup, type InfraResource } from '$lib/shared/utils/infra-nav.util';

const metrics = abacSystemResource('platform_metric');
const organizations = abacSystemResource('platform_organization');
const users = abacSystemResource('platform_user');
const auditLog = abacSystemResource('audit_log');
const systemSettings = abacSystemResource('system_setting');
const emailTemplates = abacSystemResource('email_template');
const emailLog = abacSystemResource('email_log');
const systemHealth = abacSystemResource('system_health');

/**
 * The infra pages the user may open, for the sidebar and quick menu, or null
 * when there are none. It only decides what to show: each page's own service
 * checks access again.
 */
export async function getInfraMenu(userId: string): Promise<{ groups: InfraNavGroup[] } | null> {
	const allowed: Record<InfraResource, boolean> = {
		platform_metric: await metrics.can(userId, 'read'),
		platform_organization: await organizations.can(userId, 'read'),
		platform_user: await users.can(userId, 'read'),
		audit_log: await auditLog.can(userId, 'read'),
		system_setting: await systemSettings.can(userId, 'read'),
		email_template: await emailTemplates.can(userId, 'read'),
		email_log: await emailLog.can(userId, 'read'),
		system_health: await systemHealth.can(userId, 'read')
	};
	if (!Object.values(allowed).some(Boolean)) return null;

	const links = await getExternalLinks(userId).catch(() => []);
	return { groups: buildInfraNav(links, (resource) => allowed[resource]) };
}
