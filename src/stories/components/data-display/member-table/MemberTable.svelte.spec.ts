import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import { expect, test, vi } from 'vitest';
import MemberTable from './MemberTable.svelte';

const member = {
	id: 'u1',
	member_id: 'm1',
	name: 'Ada',
	email: 'ada@example.com',
	joined_at: '2026-03-04T12:00:00Z',
	account_created_at: '2026-01-02T12:00:00Z',
	roles: ['Organizer'],
	last_active_day: null
};
const props = {
	title: 'Role Members',
	members: [member],
	totalCount: 1,
	page: 1,
	pageSize: 100,
	search: '',
	sort: 'name' as const,
	sortItems: [{ label: 'Name' }],
	memberHref: () => '/m1',
	empty: 'Nobody.',
	removeLabel: 'Remove from role',
	removeDescription: 'They lose this role.',
	onRemove: vi.fn(async () => {})
};

test('searches without leaving the page when asked to', async () => {
	const onSearch = vi.fn();
	const screen = render(MemberTable, { props: { ...props, onSearch } });
	const box = screen.getByRole('searchbox', { name: 'Search members' });
	await box.fill('ada');
	box.element().closest('form')!.requestSubmit();
	await expect.poll(() => onSearch.mock.calls).toEqual([['ada']]);
});

test('removes from the row menu once confirmed', async () => {
	const onRemove = vi.fn(async () => {});
	const screen = render(MemberTable, { props: { ...props, onRemove } });
	await screen.getByRole('button', { name: 'More for Ada' }).click();
	await page.getByRole('menuitem', { name: 'Remove from role' }).click();
	expect(onRemove).not.toHaveBeenCalled();
	await page.getByRole('button', { name: 'Remove', exact: true }).click();
	expect(onRemove).toHaveBeenCalledWith(['u1']);
});

test('offers no removal for someone who cannot be removed', async () => {
	const screen = render(MemberTable, { props: { ...props, canRemove: () => false } });
	await expect.element(screen.getByRole('link', { name: 'View Ada' })).toBeVisible();
	await expect
		.element(screen.getByRole('button', { name: 'More for Ada' }))
		.not.toBeInTheDocument();
});

test('crowns the organization owner only', async () => {
	const person = (id: string, member_role: string) => ({
		id,
		member_id: `m${id}`,
		name: `Person ${id}`,
		email: `p${id}@example.com`,
		member_role,
		joined_at: '2026-01-01T12:00:00Z',
		account_created_at: '2026-01-01T12:00:00Z',
		roles: null,
		last_active_day: null
	});
	const screen = render(MemberTable, {
		props: {
			title: 'Members',
			members: [person('1', 'owner'), person('2', 'member')],
			totalCount: 2,
			page: 1,
			pageSize: 100,
			search: '',
			sort: 'name' as const,
			sortItems: [],
			memberHref: () => '#',
			empty: 'Nobody.',
			removeLabel: 'Remove',
			removeDescription: 'Gone.',
			onRemove: async () => {}
		}
	});
	await expect.element(screen.getByRole('img', { name: 'Organization owner' })).toBeVisible();
	expect(screen.getByRole('img', { name: 'Organization owner' }).elements()).toHaveLength(1);
});
