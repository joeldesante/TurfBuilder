import { describe, expect, it, vi } from 'vitest';
import { requireOrganizationEndpoint } from './organization-endpoints-guard.service';

const { getSetting } = vi.hoisted(() => ({ getSetting: vi.fn(async () => 'false') }));
const use = (path: string) => requireOrganizationEndpoint({ path: `/organization/${path}` });

vi.mock('$lib/server/services/platform/system-settings.service', () => ({ getSetting }));

describe('requireOrganizationEndpoint', () => {
	it.each([
		'delete',
		'update',
		'update-member-role',
		'remove-member',
		'leave',
		'list-members',
		'set-active',
		'invite-member',
		'accept-invitation',
		'create-role',
		'add-team-member',
		'list',
		'something-new'
	])('keeps %s closed', async (path) => {
		await expect(use(path)).rejects.toMatchObject({ status: 'FORBIDDEN' });
	});

	it('refuses creating one while the instance has creation off', async () => {
		await expect(use('create')).rejects.toMatchObject({ status: 'FORBIDDEN' });

		getSetting.mockResolvedValueOnce('true');
		await expect(use('create')).resolves.toBeUndefined();
	});
});
