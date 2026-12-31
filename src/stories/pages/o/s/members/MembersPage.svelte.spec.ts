import { describe, it, expect, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from '@vitest/browser/context';
import MembersPage from './MembersPage.svelte';

const person = (id: string, name: string, roles: string[] = []) => ({
	id,
	member_id: `m${id}`,
	name,
	email: `${name.split(' ')[0].toLowerCase()}@example.com`,
	joined_at: new Date('2026-03-01T12:00:00Z'),
	account_created_at: new Date('2025-11-01T12:00:00Z'),
	roles,
	last_active_day: null
});

const sampleMembers = [
	person('1', 'Alice Johnson', ['Administrator', 'Organizer']),
	person('2', 'Bob Smith'),
	person('3', 'Carol White')
];

const baseProps = {
	members: sampleMembers,
	inviteLinks: [],
	slugInviteEnabled: false,
	orgSlug: 'test-org',
	onRemove: vi.fn(),
	onCreateLink: vi.fn(),
	onRevokeLink: vi.fn(),
	onToggleSlugInvite: vi.fn()
};

describe('MembersPage', () => {
	it('renders the page heading', async () => {
		render(MembersPage, baseProps);
		await expect.element(page.getByRole('heading', { level: 1 })).toHaveTextContent('Members');
	});

	it('renders each member name and email', async () => {
		render(MembersPage, baseProps);
		await expect.element(page.getByText('Alice Johnson')).toBeVisible();
		await expect.element(page.getByText('alice@example.com')).toBeVisible();
		await expect.element(page.getByText('Bob Smith')).toBeVisible();
	});

	it('links each name to that member', async () => {
		render(MembersPage, baseProps);
		await expect
			.element(page.getByRole('link', { name: 'Alice Johnson', exact: true }))
			.toHaveAttribute('href', '/o/test-org/s/members/m1');
	});

	it('shows empty state when no members', async () => {
		render(MembersPage, { ...baseProps, members: [] });
		await expect.element(page.getByText('No members yet.')).toBeVisible();
	});

	it('shows the highest role and how many more there are', async () => {
		render(MembersPage, baseProps);
		await expect.element(page.getByText('Administrator')).toBeVisible();
		await expect.element(page.getByText('+1')).toHaveAttribute('title', 'Organizer');
	});

	it('removes a member from their menu only after confirming', async () => {
		const onRemove = vi.fn().mockResolvedValue(undefined);
		render(MembersPage, { ...baseProps, onRemove });

		await page.getByRole('button', { name: 'More for Alice Johnson' }).click();
		await page.getByRole('menuitem', { name: 'Remove member' }).click();
		expect(onRemove).not.toHaveBeenCalled();

		await page.getByRole('button', { name: 'Remove', exact: true }).click();
		expect(onRemove).toHaveBeenCalledWith(['1']);
	});

	it('removes the selected members together', async () => {
		const onRemove = vi.fn().mockResolvedValue(undefined);
		render(MembersPage, { ...baseProps, onRemove });
		const bulk = page.getByRole('button', { name: 'Remove selected' });
		await expect.element(bulk).toBeDisabled();

		await page.getByRole('checkbox', { name: 'Select row' }).nth(0).click();
		await page.getByRole('checkbox', { name: 'Select row' }).nth(1).click();
		await bulk.click();
		await page.getByRole('button', { name: 'Remove', exact: true }).click();

		expect(onRemove).toHaveBeenCalledWith(['1', '2']);
	});

	it('keeps the search and sort when paging', async () => {
		render(MembersPage, {
			...baseProps,
			search: 'al',
			sort: 'newest' as const,
			totalCount: 250,
			pageSize: 100
		});
		await expect.element(page.getByRole('searchbox', { name: 'Search members' })).toHaveValue('al');
		await expect
			.element(page.getByRole('link', { name: 'Next page' }))
			.toHaveAttribute('href', '?q=al&sort=newest&page=2');
	});

	it('offers the viewer no way to remove themselves', async () => {
		render(MembersPage, { ...baseProps, currentUserId: '1' });
		await expect
			.element(page.getByRole('button', { name: 'More for Alice Johnson' }))
			.not.toBeInTheDocument();

		await page.getByRole('checkbox', { name: 'Select row' }).nth(0).click();
		await expect.element(page.getByRole('button', { name: 'Remove selected' })).toBeDisabled();
	});

	it('shows the invite links section', async () => {
		render(MembersPage, baseProps);
		await expect.element(page.getByRole('heading', { name: 'Invite Links' })).toBeVisible();
	});

	it('shows no page links when every member fits on one page', async () => {
		render(MembersPage, baseProps);
		await expect.element(page.getByText('Showing 1–3 of 3 members.').first()).toBeVisible();
		await expect
			.element(page.getByRole('link', { name: 'Next page' }).first())
			.not.toBeInTheDocument();
	});

	it('pages through a large membership', async () => {
		render(MembersPage, { ...baseProps, totalCount: 1250, page: 2, pageSize: 3 });
		await expect.element(page.getByText('Showing 4–6 of 1,250 members.').first()).toBeVisible();
		await expect
			.element(page.getByRole('link', { name: 'Next page' }).first())
			.toHaveAttribute('href', '?page=3');
	});
});
