import { describe, it, expect, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from '@vitest/browser/context';
import MembersPage from './MembersPage.svelte';

const sampleMembers = [
	{ id: '1', name: 'Alice Johnson', email: 'alice@example.com' },
	{ id: '2', name: 'Bob Smith', email: 'bob@example.com' },
	{ id: '3', name: 'Carol White', email: 'carol@example.com' }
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

	it('shows empty state when no members', async () => {
		render(MembersPage, { ...baseProps, members: [] });
		await expect.element(page.getByText('No members yet.')).toBeVisible();
	});

	it('shows a remove button for each member', async () => {
		render(MembersPage, baseProps);
		const removeButtons = page.getByRole('button', { name: 'Remove member' });
		await expect.element(removeButtons.first()).toBeVisible();
	});

	it('calls onRemove with the correct user id', async () => {
		const onRemove = vi.fn().mockResolvedValue(undefined);
		render(MembersPage, { ...baseProps, onRemove });
		await page.getByRole('button', { name: 'Remove member' }).first().click();
		expect(onRemove).toHaveBeenCalledWith(sampleMembers[0].id);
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
