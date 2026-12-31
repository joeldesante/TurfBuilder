import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abacHandle } from '$lib/server/testing/abac.mock';
import { requireOrganizationEndpoint } from './organization-endpoints-guard.service';

const { pool, getSetting } = vi.hoisted(() => ({
	pool: { query: vi.fn() },
	getSetting: vi.fn(async () => 'false')
}));

const use = (path: string, body: Record<string, unknown> = {}, userId: string | null = 'u1') =>
	requireOrganizationEndpoint({ path: `/organization/${path}`, body }, userId, 'org-1');

vi.mock('$lib/server/services/platform/database.service', () => ({ POOL: pool }));
vi.mock('$lib/server/services/platform/system-settings.service', () => ({ getSetting }));

beforeEach(() => {
	vi.clearAllMocks();
	pool.query.mockResolvedValue({ rows: [{ id: 'm2', user_id: 'u2' }] });
});

describe('requireOrganizationEndpoint', () => {
	it.each(['delete', 'update-member-role', 'create-role', 'add-team-member', 'something-new'])(
		'keeps %s closed',
		async (path) => {
			await expect(use(path)).rejects.toMatchObject({ status: 'FORBIDDEN' });
		}
	);

	it('refuses creating one while the instance has creation off', async () => {
		await expect(use('create')).rejects.toMatchObject({ status: 'FORBIDDEN' });

		getSetting.mockResolvedValueOnce('true');
		await expect(use('create')).resolves.toBeUndefined();
	});

	it('asks for the permission the app would', async () => {
		await use('update');

		expect(abacHandle('organization').require).toHaveBeenCalledWith(
			'u1',
			'org-1',
			'org-1',
			'update'
		);
	});

	it('checks every organization the request names', async () => {
		await requireOrganizationEndpoint(
			{
				path: '/organization/list-members',
				query: { organizationId: 'org-1' },
				body: { organizationId: 'org-2' }
			},
			'u1',
			null
		);

		const asked = abacHandle('member').require.mock.calls.map((call) => call[1]);
		expect(asked).toEqual(['org-1', 'org-2']);
	});

	it('holds removal to the member being removed', async () => {
		await use('remove-member', { memberIdOrEmail: 'm2' });

		expect(abacHandle('member').require).toHaveBeenCalledWith('u1', 'org-1', 'm2', 'delete');
	});

	it('answers a refusal the way better-auth does', async () => {
		abacHandle('invite_link').require.mockRejectedValueOnce(
			Object.assign(new Error(), { status: 403 })
		);

		await expect(use('invite-member')).rejects.toBeTruthy();
	});

	it('lets nobody leave, or remove themselves', async () => {
		await expect(use('leave')).rejects.toMatchObject({ status: 'BAD_REQUEST' });

		pool.query.mockResolvedValue({ rows: [{ id: 'm1', user_id: 'u1' }] });
		await expect(use('remove-member', { memberIdOrEmail: 'm1' })).rejects.toMatchObject({
			status: 'BAD_REQUEST'
		});
	});

	it('leaves a signed-out request to better-auth', async () => {
		await use('list-members', {}, null);

		expect(abacHandle('member').require).not.toHaveBeenCalled();
	});
});
