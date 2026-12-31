import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import { afterEach, expect, test, vi } from 'vitest';
import { toast } from 'svelte-sonner';
import Toaster from '$components/feedback/toaster/Toaster.svelte';
import { ApiError } from '$lib/client/api';
import type { Role } from '$lib/shared/types/roles.types';
import RolesPage from './RolesPage.svelte';

const role = (id: string, name: string, weight: number, more: Partial<Role> = {}): Role => ({
	id,
	name,
	description: '',
	weight,
	system_key: null,
	editable: true,
	deletable: true,
	permissions: [],
	denied: [],
	...more
});

/** One of the "View Any Bucket" choices. */
const view = (screen: ReturnType<typeof render>, name: 'Allow' | 'Inherit' | 'Deny') =>
	screen
		.getByRole('radiogroup', { name: 'View Any Bucket', exact: true })
		.getByRole('radio', { name });
/** Clicking the radio itself misses: it is visually hidden behind its label. */
const press = (screen: ReturnType<typeof render>, name: string) =>
	screen.getByRole('radiogroup', { name: 'View Any Bucket', exact: true }).getByTitle(name).click();

const roles = [
	role('a', 'Administrator', 0, { system_key: 'admin', editable: false }),
	role('1', 'Organizer', 1),
	role('2', 'Canvasser', 2)
];

function setup(overrides: Record<string, unknown> = {}) {
	const props = {
		roles,
		onCreate: vi.fn(async () => role('3', 'New role', 3)),
		onUpdate: vi.fn(async () => {}),
		onDelete: vi.fn(async () => {}),
		onReorder: vi.fn(async () => {}),
		onSetPermission: vi.fn(async () => {}),
		memberHref: () => '/member',
		onRemoveMember: vi.fn(async () => {}),
		onLoadMembers: vi.fn(async () => ({
			items: [
				{
					id: 'u1',
					member_id: 'm1',
					name: 'Ada',
					email: 'ada@example.com',
					member_role: 'member',
					removable: true,
					joined_at: '2026-03-04T12:00:00Z',
					account_created_at: '2026-01-02T12:00:00Z',
					roles: ['Organizer'],
					last_active_day: null
				}
			],
			totalCount: 1,
			page: 1,
			pageSize: 100
		})),
		...overrides
	};
	return { props, screen: render(RolesPage, { props }) };
}

afterEach(() => {
	toast.dismiss();
});

test('selects the top editable role on load', async () => {
	const { screen } = setup();
	await expect.element(screen.getByLabelText('Role Name')).toHaveValue('Organizer');
});

test('saves a typed name and shows it in the sidebar', async () => {
	const { screen, props } = setup();
	await screen.getByLabelText('Role Name').fill('Field Lead');
	await expect.element(screen.getByRole('button', { name: 'Field Lead' })).toBeVisible();
	await screen.getByLabelText('Role Description').click();
	await vi.waitFor(() =>
		expect(props.onUpdate).toHaveBeenCalledWith('1', { name: 'Field Lead', description: '' })
	);
});

test('adds a role and focuses its name', async () => {
	const { screen } = setup();
	await screen.getByRole('button', { name: 'Add role' }).click();
	await expect.element(screen.getByLabelText('Role Name')).toHaveValue('New role');
	await expect.element(screen.getByLabelText('Role Name')).toHaveFocus();
});

test('saves a switch and locks it until the save ends', async () => {
	let finish = () => {};
	const onSetPermission = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
	const { screen } = setup({ onSetPermission });
	await press(screen, 'Allow');
	await expect.element(view(screen, 'Allow')).toBeChecked();
	await expect.element(view(screen, 'Allow')).toBeDisabled();
	expect(onSetPermission).toHaveBeenCalledExactlyOnceWith('1', 'bucket.read', 'allow');

	finish();
	await expect.element(view(screen, 'Allow')).toBeEnabled();
});

test('puts a switch back when the server refuses', async () => {
	render(Toaster);
	const onSetPermission = vi.fn(async () => {
		throw new ApiError('You can only give out permissions you have yourself.', 403);
	});
	const { screen } = setup({ onSetPermission });
	await press(screen, 'Allow');
	await expect
		.element(page.getByText('You can only give out permissions you have yourself.'))
		.toBeVisible();
	await expect.element(view(screen, 'Inherit')).toBeChecked();
});

test('deletes the selected role once confirmed', async () => {
	const { screen, props } = setup();
	await screen.getByRole('button', { name: 'Delete Role' }).click();
	const dialog = page.getByRole('dialog', { name: 'Are you sure?' });
	await dialog.getByRole('button', { name: 'Delete Role' }).click();
	await expect.element(screen.getByRole('button', { name: 'Organizer' })).not.toBeInTheDocument();
	expect(props.onDelete).toHaveBeenCalledWith('1');
	await expect.element(screen.getByLabelText('Role Name')).toHaveValue('Canvasser');
});

test('keeps the role when the delete is cancelled', async () => {
	const { screen, props } = setup();
	await screen.getByRole('button', { name: 'Delete Role' }).click();
	await page.getByRole('button', { name: 'Cancel' }).click();
	await expect.element(screen.getByRole('button', { name: 'Organizer' })).toBeVisible();
	expect(props.onDelete).not.toHaveBeenCalled();
});

test('shows the admin role without letting it be changed', async () => {
	const admin = role('a', 'Administrator', 0, {
		system_key: 'admin',
		editable: false,
		deletable: false,
		permissions: ['bucket.read']
	});
	const { screen } = setup({ roles: [admin, role('1', 'Organizer', 1)] });
	await screen.getByRole('button', { name: /Administrator/ }).click();
	await expect.element(screen.getByLabelText('Role Name')).toHaveValue('Administrator');
	await expect.element(screen.getByLabelText('Role Name')).toBeDisabled();
	await expect.element(screen.getByLabelText('Role Description')).toBeDisabled();
	await expect.element(view(screen, 'Deny')).toBeDisabled();
	await expect.element(screen.getByRole('button', { name: 'Delete Role' })).not.toBeInTheDocument();
});

test('hides what the user may not do', async () => {
	const { screen } = setup({ canCreate: false, grantable: [] });
	await expect.element(screen.getByRole('button', { name: 'Add role' })).not.toBeInTheDocument();
	await expect.element(view(screen, 'Allow')).toBeDisabled();
});

test('lets Everyone be set but not renamed, with no members tab', async () => {
	const everyone = role('e', 'Everyone', 0, { system_key: 'everyone', deletable: false });
	const { screen, props } = setup({ roles: [...roles, everyone] });
	await screen.getByRole('button', { name: 'Everyone' }).click();
	await expect.element(screen.getByLabelText('Role Name')).toBeDisabled();
	await expect
		.element(screen.getByRole('button', { name: 'Members', exact: true }))
		.not.toBeInTheDocument();
	await press(screen, 'Deny');
	expect(props.onSetPermission).toHaveBeenCalledWith('e', 'bucket.read', 'deny');
});

test('marks only the roles that cannot be changed with a lock', async () => {
	const { screen } = setup();
	await expect
		.element(
			screen.getByRole('button', { name: /Administrator/ }).getByRole('img', { name: 'View only' })
		)
		.toBeVisible();
	await expect
		.element(
			screen.getByRole('button', { name: 'Organizer' }).getByRole('img', { name: 'View only' })
		)
		.not.toBeInTheDocument();
});

test('lists the members of the selected role on the members tab', async () => {
	const { screen, props } = setup();
	await screen.getByRole('button', { name: 'Members', exact: true }).click();
	await expect.element(screen.getByText('ada@example.com')).toBeVisible();
	expect(props.onLoadMembers).toHaveBeenCalledWith('1', { page: 1, q: '', sort: 'name' });
});

test('has no members tab for someone who may not view members', async () => {
	const { screen } = setup({ grantable: [] });
	await expect
		.element(screen.getByRole('button', { name: 'Members', exact: true }))
		.not.toBeInTheDocument();
});
