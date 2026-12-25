import { describe, it, expect, vi, beforeEach } from 'vitest';

/** Every infra function checks its system grant first and touches nothing when refused. */

const db = vi.hoisted(() => ({
	query: vi.fn(),
	connect: vi.fn(),
	withTransaction: vi.fn(),
	withOrgTransaction: vi.fn()
}));

const U = '11111111-1111-4111-8111-111111111111';

const T = '22222222-2222-4222-8222-222222222222';

const denied = { status: 403 };

const CASES: [string, string, () => Promise<unknown>][] = [
	['audit_log:read', 'listAuditEvents', () => audit.listAuditEvents(U, {}, 1)],
	['audit_log:read', 'listAuditEventsFor', () => audit.listAuditEventsFor(U, { type: 'user', id: T }, 1)],
	['email_log:read', 'listEmailLog', () => emailLog.listEmailLog(U, {}, 1)],
	['email_log:read', 'emailLogTemplates', () => emailLog.emailLogTemplates(U)],
	['email_log:read', 'listUserEmails', () => users.listUserEmails(U, T, 1)],
	['email_template:read', 'listEmailTemplates', () => templates.listEmailTemplates(U)],
	['email_template:read', 'getEmailTemplate', () => templates.getEmailTemplate(U, 'k')],
	['email_template:update', 'updateEmailTemplate', () => templates.updateEmailTemplate(U, 'k', { subject: 's', htmlBody: 'b' })],
	['email_template:update', 'resetEmailTemplate', () => templates.resetEmailTemplate(U, 'k')],
	['email_template:update', 'sendTemplateTest', () => templates.sendTemplateTest(U, 'k')],
	['platform_organization:read', 'listOrgs', () => orgs.listOrgs(U, {}, 1)],
	['platform_organization:read', 'getOrg', () => orgs.getOrg(U, T)],
	['platform_organization:read', 'listOrgMembers', () => orgs.listOrgMembers(U, T, 1)],
	['platform_organization:read', 'listOrgInvitations', () => orgs.listOrgInvitations(U, T)],
	['platform_organization:read', 'listOrgActivity', () => orgs.listOrgActivity(U, T, 1)],
	['platform_organization:read', 'listOrgAudit', () => orgs.listOrgAudit(U, T, 1)],
	['platform_organization:read', 'getOrgActivitySeries', () => metrics.getOrgActivitySeries(U, T)],
	['platform_organization:update', 'suspendOrg', () => orgs.suspendOrg(U, T, 'r')],
	['platform_organization:update', 'unsuspendOrg', () => orgs.unsuspendOrg(U, T)],
	['platform_organization:update', 'restoreOrg', () => orgs.restoreOrg(U, T)],
	['platform_organization:update', 'transferOwnership', () => orgs.transferOwnership(U, T, T)],
	['platform_organization:update', 'removeMember', () => orgs.removeMember(U, T)],
	['platform_organization:update', 'cancelInvitation', () => orgs.cancelInvitation(U, T)],
	['platform_organization:update', 'revokeInviteLink', () => orgs.revokeInviteLink(U, 'l')],
	['platform_organization:delete', 'deleteOrg', () => orgs.deleteOrg(U, T, 's')],
	['platform_user:read', 'listUsers', () => users.listUsers(U, {}, 1)],
	['platform_user:read', 'getUser', () => users.getUser(U, T)],
	['platform_user:read', 'listUserMemberships', () => users.listUserMemberships(U, T)],
	['platform_user:read', 'listUserSessions', () => users.listUserSessions(U, T)],
	['platform_user:read', 'listUserActivity', () => users.listUserActivity(U, T, 1)],
	['platform_user:read', 'listUserEmails', () => users.listUserEmails(U, T, 1)],
	['platform_user:read', 'listUserAudit', () => users.listUserAudit(U, T, 1)],
	['platform_user:read', 'getUserActivitySeries', () => metrics.getUserActivitySeries(U, T)],
	['platform_user:update', 'revokeUserSessions', () => users.revokeUserSessions(U, T)],
	['platform_user:update', 'revokeSession', () => users.revokeSession(U, T)],
	['platform_user:update', 'updateUser', () => users.updateUser(U, T, {})],
	['platform_user:update', 'sendPasswordReset', () => users.sendPasswordReset(U, T)],
	['platform_user:update', 'sendVerificationEmail', () => users.sendVerificationEmail(U, T)],
	['platform_user:update', 'resetTwoFactor', () => users.resetTwoFactor(U, T)],
	['platform_user:update', 'suspendUser', () => users.suspendUser(U, T, { reason: 'r' })],
	['platform_user:update', 'unsuspendUser', () => users.unsuspendUser(U, T)],
	['platform_user:delete', 'deleteUser', () => users.deleteUser(U, T, 'e')],
	['platform_user:impersonate', 'startImpersonation', () => impersonation.startImpersonation(U, T, new Headers())],
	['platform_metric:read', 'getPlatformMetric', () => metrics.getPlatformMetric(U, 'signups', '7d', 'day')],
	['platform_metric:read', 'getPlatformMetrics', () => metrics.getPlatformMetrics(U, '7d', 'day')],
	['platform_metric:read', 'getPlatformOverview', () => metrics.getPlatformOverview(U)],
	['system_health:read', 'getSystemHealth', () => health.getSystemHealth(U)],
	['system_setting:update', 'sendTestMail', () => tests.sendTestMail(U)],
	['system_setting:update', 'testStorageConnection', () => tests.testStorageConnection(U)],
	['system_setting:update', 'setIntegrationEnabled', () => integrations.setIntegrationEnabled(U, 'x', true)]
];

vi.mock('$env/dynamic/private', () => ({ env: {} }));
vi.mock('$lib/auth', () => ({ getAuth: vi.fn(), resetAuth: vi.fn() }));
vi.mock('$lib/server/services/platform/database.service', () => ({
	POOL: { query: db.query, connect: db.connect },
	withTransaction: db.withTransaction,
	withOrgTransaction: db.withOrgTransaction
}));

import { abacSystemHandle } from '$lib/server/testing/abac.mock';
import * as audit from '$lib/server/services/platform/audit.service';
import * as emailLog from '$lib/server/services/platform/email-log.service';
import * as templates from '$lib/server/services/platform/email-templates.service';
import * as orgs from '$lib/server/services/platform/platform-organizations.service';
import * as users from '$lib/server/services/platform/platform-users.service';
import * as health from '$lib/server/services/platform/system-health.service';
import * as tests from '$lib/server/services/platform/system-tests.service';
import * as metrics from '$lib/server/services/reporting/platform-metrics.service';
import * as integrations from '$lib/server/services/extensions/integrations.service';
import * as impersonation from '$lib/server/services/access/impersonation.service';

beforeEach(() => vi.clearAllMocks());

describe('infra access', () => {
	it.each(CASES)('needs %s for %s', async (action, _name, call) => {
		const [type, verb] = action.split(':');
		abacSystemHandle(type).require.mockRejectedValueOnce(denied);

		await expect(call()).rejects.toBe(denied);

		expect(abacSystemHandle(type).require).toHaveBeenCalledWith(U, verb);
		for (const touched of Object.values(db)) expect(touched).not.toHaveBeenCalled();
	});
});
