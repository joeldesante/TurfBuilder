import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('$env/dynamic/private', () => ({
	env: { DATABASE_URL: 'postgresql://test:test@localhost/test' }
}));

const { mockClient, platformRevoke } = vi.hoisted(() => ({
	mockClient: { query: vi.fn(), release: vi.fn() },
	platformRevoke: vi.fn(async () => undefined)
}));

// A function expression, not an arrow: the Pool mock is called with `new`.
vi.mock('pg', () => ({
	Pool: vi.fn(function () {
		return {
			query: mockClient.query,
			connect: vi.fn().mockResolvedValue(mockClient),
			on: vi.fn(),
			end: vi.fn()
		};
	})
}));

vi.mock('$lib/server/services/platform/platform-organizations.service', () => ({
	revokeInviteLink: platformRevoke
}));

const { recordEvent } = vi.hoisted(() => ({ recordEvent: vi.fn(async () => undefined) }));
vi.mock('$lib/server/services/platform/activity.service', () => ({ recordEvent }));

const ORG = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';

import {
	listInviteLinks,
	createInviteLink,
	revokeInviteLink,
	setSlugInvite,
	getInvite,
	acceptInvite
} from '$lib/server/services/organizations/invite-links.service';
import { abacHandle } from '$lib/server/testing/abac.mock';

/** Answers the caller's membership (`member` false: not one) and everything else with `rest`. */
function stub(rest: (sql: string) => unknown = () => ({ rowCount: 1, rows: [] }), member = true) {
	mockClient.query.mockImplementation((sql: string) => {
		if (sql.includes('JOIN auth.organization o ON o.id = m.organization_id')) {
			return Promise.resolve(
				member
					? {
							rowCount: 1,
							rows: [{ organization_id: ORG, role: 'member', suspended: false, deleted: false }]
						}
					: { rowCount: 0, rows: [] }
			);
		}
		return Promise.resolve(rest(sql));
	});
}

function sqlRun(fragment: string) {
	return mockClient.query.mock.calls.find((c) => String(c[0]).includes(fragment));
}

beforeEach(() => {
	vi.clearAllMocks();
	stub();
});


describe('listInviteLinks', () => {
	it("returns the org's links and treats a missing slug row as off", async () => {
		stub((sql) =>
			sql.includes('FROM org_invite_link')
				? { rowCount: 1, rows: [{ id: 'l1' }] }
				: { rowCount: 0, rows: [] }
		);

		expect(await listInviteLinks('u1', ORG)).toEqual({
			links: [{ id: 'l1' }],
			slugInviteEnabled: false
		});
		expect(sqlRun('FROM org_invite_link')![1]).toEqual([ORG]);
	});

	// An infra admin closing a link sets its expiry to now rather than deleting
	// it, so a revoked link has to drop out of the list by being expired.
	it('lists only open links: no expiry, or one still ahead', async () => {
		stub();

		await listInviteLinks('u1', ORG);

		const sql = String(sqlRun('FROM org_invite_link')![0]);
		expect(sql).toContain('expires_at IS NULL OR expires_at > now()');
	});
});

describe('createInviteLink', () => {
	it('creates a link with a random token for the org', async () => {
		stub(() => ({ rowCount: 1, rows: [{ id: 'tok' }] }));

		await createInviteLink('u1', ORG, '2026-12-31');

		const [, values] = sqlRun('INSERT INTO org_invite_link')!;
		expect(values[0]).toMatch(/^[A-Za-z0-9_-]{21}$/);
		// A bare date lasts through that day.
		expect(values.slice(1)).toEqual([ORG, 'u1', '2026-12-31T23:59:59Z']);
	});

	it('keeps an exact time as given', async () => {
		stub(() => ({ rowCount: 1, rows: [{ id: 'tok' }] }));

		await createInviteLink('u1', ORG, '2026-12-31T23:59:59.000-05:00');

		expect(sqlRun('INSERT INTO org_invite_link')![1][3]).toBe('2026-12-31T23:59:59.000-05:00');
	});
});

describe('revokeInviteLink', () => {
	it('answers 404 for an unknown link', async () => {
		stub(() => ({ rowCount: 0, rows: [] }));

		await expect(revokeInviteLink('u1', 'tok')).rejects.toMatchObject({ status: 404 });
	});

	it("answers 404 for another org's link, as if it did not exist", async () => {
		stub(() => ({ rowCount: 1, rows: [{ org_id: ORG }] }), false);

		await expect(revokeInviteLink('u1', 'tok')).rejects.toMatchObject({
			status: 404,
			body: { message: 'Invite link not found.' }
		});
		expect(sqlRun('DELETE FROM org_invite_link')).toBeUndefined();
	});

	it('deletes the link for staff with member.invite', async () => {
		stub(() => ({ rowCount: 1, rows: [{ org_id: ORG }] }));

		await revokeInviteLink('u1', 'tok');

		expect(sqlRun('DELETE FROM org_invite_link')![1]).toEqual(['tok', ORG]);
	});
});

describe('setSlugInvite', () => {
	it('saves the toggle for the org', async () => {
		await setSlugInvite('u1', ORG, true);

		expect(sqlRun('INSERT INTO org_slug_invite')![1]).toEqual([ORG, true]);
	});
});

describe('joining through a link', () => {
	const invite = { orgId: ORG, orgName: 'Riverside', orgSlug: 'riverside' };

	/** The token link answers `link`, the slug invite `slug`, the member check `member`. */
	function lookups({ link = true, slug = false, member = false } = {}) {
		mockClient.query.mockImplementation(async (sql: string) => {
			if (sql.includes('FROM org_invite_link l'))
				return { rowCount: link ? 1 : 0, rows: link ? [invite] : [] };
			if (sql.includes('JOIN org_slug_invite'))
				return { rowCount: slug ? 1 : 0, rows: slug ? [invite] : [] };
			if (sql.includes('SELECT 1 FROM auth.member')) return { rowCount: member ? 1 : 0, rows: [] };
			return { rowCount: 1, rows: [{ id: 'm1' }] };
		});
	}

	it('answers 404 for a token that joins nothing', async () => {
		lookups({ link: false, slug: false });

		await expect(getInvite('tok', 'u1')).rejects.toMatchObject({ status: 404 });
		await expect(acceptInvite('u1', 'tok')).rejects.toMatchObject({ status: 404 });
		expect(sqlRun('INSERT INTO auth.member')).toBeUndefined();
	});

	it('falls back to an open slug invite', async () => {
		lookups({ link: false, slug: true });

		expect(await getInvite('riverside', null)).toEqual({ ...invite, alreadyMember: false });
	});

	it('says whether the caller is already a member', async () => {
		lookups({ member: true });

		expect((await getInvite('tok', 'u1')).alreadyMember).toBe(true);
	});

	it('adds the caller as a plain member and records that they joined', async () => {
		lookups();

		expect(await acceptInvite('u1', 'tok')).toEqual({ orgSlug: 'riverside' });
		expect(sqlRun('INSERT INTO auth.member')![1]).toEqual(['u1', ORG]);
		expect(recordEvent).toHaveBeenCalledWith('member.joined', {
			userId: 'u1',
			orgId: ORG,
			sourceKey: 'member.joined:m1'
		});
	});

	it('changes nothing for someone already in the org', async () => {
		lookups({ member: true });

		await acceptInvite('u1', 'tok');

		expect(sqlRun('INSERT INTO auth.member')).toBeUndefined();
		expect(recordEvent).not.toHaveBeenCalled();
	});
});

describe('access', () => {
	it.each([
		['listInviteLinks', () => listInviteLinks('u1', ORG), 'read'],
		['createInviteLink', () => createInviteLink('u1', ORG, null), 'create'],
		['setSlugInvite', () => setSlugInvite('u1', ORG, true), 'update'],
		['revokeInviteLink', () => revokeInviteLink('u1', 'link-1'), 'delete']
	])('%s checks invite_link %s on the type', async (_name, run, verb) => {
		stub((sql) =>
			sql.includes('SELECT org_id FROM org_invite_link')
				? { rowCount: 1, rows: [{ org_id: ORG }] }
				: { rowCount: 1, rows: [{ id: 'link-1' }] }
		);
		await run();

		expect(abacHandle('invite_link').require).toHaveBeenCalledWith('u1', ORG, null, verb);
	});

	it('creates no link when the check fails', async () => {
		abacHandle('invite_link').require.mockRejectedValueOnce(new Error('denied'));

		await expect(createInviteLink('u1', ORG, null)).rejects.toThrow('denied');
		expect(sqlRun('INSERT INTO org_invite_link')).toBeUndefined();
	});
});
