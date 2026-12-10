import { describe, it, expect, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from '@vitest/browser/context';
import RolesPage from './RolesPage.svelte';

const roles = [
	{ id: 'r1', name: 'Owner', is_owner: true, is_default: false, permissions: null },
	{ id: 'r2', name: 'Member', is_owner: false, is_default: true, permissions: ['survey:read'] },
	{ id: 'r3', name: 'Volunteer', is_owner: false, is_default: false, permissions: [] }
];

const baseProps = {
	roles,
	roleDetailHref: (id: string) => `/roles/${id}`,
	onCreate: vi.fn(),
	onDelete: vi.fn()
};

describe('RolesPage', () => {
	describe('rendering', () => {
		it('renders the Roles heading', async () => {
			render(RolesPage, baseProps);
			await expect.element(page.getByRole('heading', { level: 1 })).toHaveTextContent('Roles');
		});

		it('renders each role name', async () => {
			render(RolesPage, baseProps);
			await expect.element(page.getByText('Owner')).toBeVisible();
			await expect.element(page.getByText('Member')).toBeVisible();
			await expect.element(page.getByText('Volunteer')).toBeVisible();
		});

		it('renders links to role detail pages', async () => {
			render(RolesPage, baseProps);
			const ownerLink = page.getByRole('link', { name: /Owner/ });
			await expect.element(ownerLink).toBeVisible();
			expect(ownerLink.element().getAttribute('href')).toBe('/roles/r1');
		});

		it('shows "All permissions" for owner roles', async () => {
			render(RolesPage, baseProps);
			await expect.element(page.getByText('All permissions')).toBeVisible();
		});

		it('shows permission count for non-owner roles', async () => {
			render(RolesPage, baseProps);
			await expect.element(page.getByText('1')).toBeVisible(); // Member has 1 permission
		});

		it('shows Default=Yes for the default role', async () => {
			render(RolesPage, baseProps);
			await expect.element(page.getByText('Yes')).toBeVisible();
		});
	});

	describe('new role button', () => {
		it('renders a New Role button in the header', async () => {
			render(RolesPage, baseProps);
			await expect.element(page.getByRole('button', { name: 'New Role' })).toBeVisible();
		});

		it('calls onNewRole when pressed', async () => {
			const onNewRole = vi.fn();
			render(RolesPage, { ...baseProps, onNewRole });
			await page.getByRole('button', { name: 'New Role' }).click();
			expect(onNewRole).toHaveBeenCalledOnce();
		});
	});

	describe('reordering', () => {
		it('renders a drag handle for each unlocked role', async () => {
			render(RolesPage, baseProps);
			await expect.element(page.getByLabelText('Drag to reorder Volunteer')).toBeVisible();
		});

		it('gives the owner role no drag handle', async () => {
			render(RolesPage, baseProps);
			await expect.element(page.getByLabelText('Drag to reorder Owner')).not.toBeInTheDocument();
		});

		it('keeps the owner role first even when it is not first in the data', async () => {
			render(RolesPage, { ...baseProps, roles: [roles[1], roles[2], roles[0]] });
			const items = page.getByRole('listitem');
			await expect.element(items.nth(0)).toHaveTextContent('Owner');
			await expect.element(items.nth(1)).toHaveTextContent('Volunteer');
		});

		it('locks the weight 0 administrator role at the top', async () => {
			const admin = {
				id: 'r5',
				name: 'Administrator',
				is_default: false,
				weight: 0,
				permissions: []
			};
			render(RolesPage, { ...baseProps, roles: [roles[2], admin, roles[1]] });
			await expect
				.element(page.getByLabelText('Drag to reorder Administrator'))
				.not.toBeInTheDocument();
			await expect.element(page.getByRole('listitem').nth(0)).toHaveTextContent('Administrator');
		});

		it('gives the default role no drag handle', async () => {
			render(RolesPage, baseProps);
			await expect.element(page.getByLabelText('Drag to reorder Member')).not.toBeInTheDocument();
		});

		it('keeps the default role last even when it is not last in the data', async () => {
			const extra = { id: 'r4', name: 'Canvasser', is_default: false, permissions: [] };
			render(RolesPage, { ...baseProps, roles: [roles[1], roles[0], roles[2], extra] });
			const items = page.getByRole('listitem');
			await expect.element(items.nth(0)).toHaveTextContent('Owner');
			await expect.element(items.nth(1)).toHaveTextContent('Volunteer');
			await expect.element(items.nth(2)).toHaveTextContent('Canvasser');
			await expect.element(items.nth(3)).toHaveTextContent('Member');
		});

		it('lists the owner first, the others in order, and the default role last', async () => {
			render(RolesPage, baseProps);
			const items = page.getByRole('listitem');
			await expect.element(items.nth(0)).toHaveTextContent('Owner');
			await expect.element(items.nth(1)).toHaveTextContent('Volunteer');
			await expect.element(items.nth(2)).toHaveTextContent('Member');
		});
	});

	describe('delete button', () => {
		it('does not render delete button for owner role', async () => {
			render(RolesPage, baseProps);
			const deleteButtons = page.getByRole('button', { name: 'Delete role' });
			// Only Volunteer (non-owner, non-default) should have delete
			expect((await deleteButtons.all()).length).toBe(1);
		});

		it('calls onDelete with the role id when delete is clicked', async () => {
			const onDelete = vi.fn().mockResolvedValue(undefined);
			render(RolesPage, { ...baseProps, onDelete });
			await page.getByRole('button', { name: 'Delete role' }).click();
			expect(onDelete).toHaveBeenCalledWith('r3');
		});
	});

	describe('duplicate button', () => {
		it('renders no duplicate button when onDuplicate is not given', async () => {
			render(RolesPage, baseProps);
			await expect
				.element(page.getByRole('button', { name: 'Duplicate role' }))
				.not.toBeInTheDocument();
		});

		it('renders a duplicate button for each role except the owner', async () => {
			render(RolesPage, { ...baseProps, onDuplicate: vi.fn() });
			const buttons = page.getByRole('button', { name: 'Duplicate role' });
			expect((await buttons.all()).length).toBe(2);
		});

		it('calls onDuplicate with the role id when clicked', async () => {
			const onDuplicate = vi.fn().mockResolvedValue(undefined);
			render(RolesPage, { ...baseProps, onDuplicate });
			await page
				.getByRole('listitem')
				.filter({ hasText: 'Volunteer' })
				.getByRole('button', { name: 'Duplicate role' })
				.click();
			expect(onDuplicate).toHaveBeenCalledWith('r3');
		});
	});

	// The create-role form was removed from RolesPage in 98badd4 while the page
	// still takes onCreate. Skipped until #196 decides whether it comes back.
	describe.skip('create role form', () => {
		it('renders the role name input', async () => {
			render(RolesPage, baseProps);
			await expect.element(page.getByPlaceholder('Role name')).toBeVisible();
		});

		it('renders the Create button', async () => {
			render(RolesPage, baseProps);
			await expect.element(page.getByRole('button', { name: 'Create' })).toBeVisible();
		});

		it('disables the Create button when input is empty', async () => {
			render(RolesPage, baseProps);
			await expect.element(page.getByRole('button', { name: 'Create' })).toBeDisabled();
		});

		it('calls onCreate with the trimmed name on click', async () => {
			const onCreate = vi.fn().mockResolvedValue(undefined);
			render(RolesPage, { ...baseProps, onCreate });
			await page.getByPlaceholder('Role name').fill('Canvasser');
			await page.getByRole('button', { name: 'Create' }).click();
			expect(onCreate).toHaveBeenCalledWith('Canvasser');
		});

		it('shows error message when onCreate rejects', async () => {
			const onCreate = vi.fn().mockRejectedValue(new Error('Name already taken'));
			render(RolesPage, { ...baseProps, onCreate });
			await page.getByPlaceholder('Role name').fill('Duplicate');
			await page.getByRole('button', { name: 'Create' }).click();
			await expect.element(page.getByText('Name already taken')).toBeVisible();
		});
	});
});
