import { describe, it, expect, vi, onTestFinished } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from '@vitest/browser/context';
import MembersPage from './MembersPage.svelte';

const sampleMembers = [
	{ id: '1', name: 'Alice Johnson', email: 'alice@example.com', role_id: 'r1', role_name: 'Owner' },
	{ id: '2', name: 'Bob Smith', email: 'bob@example.com', role_id: 'r2', role_name: 'Member' },
	{ id: '3', name: 'Carol White', email: 'carol@example.com', role_id: null, role_name: null }
];

const sampleRoles = [
	{ id: 'r1', name: 'Owner' },
	{ id: 'r2', name: 'Member' }
];

const baseProps = {
	members: sampleMembers,
	roles: sampleRoles,
	canRemoveMembers: false,
	canManageRoles: false,
	canInvite: false,
	inviteLinks: [],
	slugInviteEnabled: false,
	orgSlug: 'test-org',
	onRemove: vi.fn(),
	onAssignRole: vi.fn(),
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

	it('renders member role names', async () => {
		render(MembersPage, baseProps);
		await expect.element(page.getByText('Owner', { exact: true })).toBeVisible();
		await expect.element(page.getByText('Member', { exact: true })).toBeVisible();
	});

	it('shows empty state when no members', async () => {
		render(MembersPage, { ...baseProps, members: [] });
		await expect.element(page.getByText('No members yet.')).toBeVisible();
	});

	it('shows remove buttons when canRemoveMembers is true', async () => {
		render(MembersPage, { ...baseProps, canRemoveMembers: true });
		const removeButtons = page.getByRole('button', { name: 'Remove member' });
		await expect.element(removeButtons.first()).toBeVisible();
	});

	it('hides remove buttons when canRemoveMembers is false', async () => {
		render(MembersPage, baseProps);
		await expect
			.element(page.getByRole('button', { name: 'Remove member' }))
			.not.toBeInTheDocument();
	});

	it('calls onRemove with the correct user id', async () => {
		const onRemove = vi.fn().mockResolvedValue(undefined);
		render(MembersPage, { ...baseProps, canRemoveMembers: true, onRemove });
		await page.getByRole('button', { name: 'Remove member' }).first().click();
		expect(onRemove).toHaveBeenCalledWith(sampleMembers[0].id);
	});

	it('shows InviteLinksSection when canInvite is true', async () => {
		render(MembersPage, { ...baseProps, canInvite: true });
		await expect.element(page.getByRole('heading', { name: 'Invite Links' })).toBeVisible();
	});

	it('hides InviteLinksSection when canInvite is false', async () => {
		render(MembersPage, baseProps);
		await expect
			.element(page.getByRole('heading', { name: 'Invite Links' }))
			.not.toBeInTheDocument();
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

	describe('assigning a role', () => {
		const manage = { ...baseProps, canManageRoles: true };

		it('shows plain text, not a dropdown, without permission to manage roles', async () => {
			render(MembersPage, { props: baseProps });
			await expect
				.element(page.getByRole('button', { name: 'Role for Alice Johnson' }))
				.not.toBeInTheDocument();
		});

		it("shows each member's role in a dropdown", async () => {
			render(MembersPage, { props: manage });
			await expect
				.element(page.getByRole('button', { name: 'Role for Bob Smith' }))
				.toHaveTextContent('Member');
			await expect
				.element(page.getByRole('button', { name: 'Role for Carol White' }))
				.toHaveTextContent('— No role —');
		});

		it('assigns the chosen role', async () => {
			const onAssignRole = vi.fn().mockResolvedValue(undefined);
			render(MembersPage, { props: { ...manage, onAssignRole } });

			await page.getByRole('button', { name: 'Role for Carol White' }).click();
			await page.getByRole('option', { name: 'Owner' }).click();

			expect(onAssignRole).toHaveBeenCalledWith('3', 'r1');
		});

		it('removes a role by choosing no role', async () => {
			const onAssignRole = vi.fn().mockResolvedValue(undefined);
			render(MembersPage, { props: { ...manage, onAssignRole } });

			await page.getByRole('button', { name: 'Role for Bob Smith' }).click();
			await page.getByRole('option', { name: '— No role —' }).click();

			expect(onAssignRole).toHaveBeenCalledWith('2', null);
		});

		it('goes back to the real role when the change is refused', async () => {
			const onAssignRole = vi.fn().mockRejectedValue(new Error('refused'));
			// The page lets a refusal pass through to its caller, which is not under test here, so
			// the rejection would otherwise be reported as an unhandled error and fail the run.
			const swallow = (event: PromiseRejectionEvent) => event.preventDefault();
			window.addEventListener('unhandledrejection', swallow);
			onTestFinished(() => window.removeEventListener('unhandledrejection', swallow));
			render(MembersPage, { props: { ...manage, onAssignRole } });

			await page.getByRole('button', { name: 'Role for Bob Smith' }).click();
			await page
				.getByRole('option', { name: 'Owner' })
				.click()
				.catch(() => {});

			await expect
				.element(page.getByRole('button', { name: 'Role for Bob Smith' }))
				.toHaveTextContent('Member');
		});
	});
});
