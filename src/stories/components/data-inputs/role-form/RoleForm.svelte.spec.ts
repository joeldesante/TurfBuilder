import { render } from 'vitest-browser-svelte';
import { expect, test, vi } from 'vitest';
import RoleForm from './RoleForm.svelte';

const role = { name: 'Organizer', description: 'Manages turfs.' };
type Screen = ReturnType<typeof render>;
/** One of a permission's three choices. */
const choice = (screen: Screen, label: string, name: 'Allow' | 'Inherit' | 'Deny') =>
	screen.getByRole('radiogroup', { name: label, exact: true }).getByRole('radio', { name });

test('starts with the given values and switches', async () => {
	const screen = render(RoleForm, {
		props: { initialValues: role, permissions: ['bucket.read'] }
	});
	await expect.element(screen.getByLabelText('Role Name')).toHaveValue('Organizer');
	await expect.element(choice(screen, 'View Any Bucket', 'Allow')).toBeChecked();
	await expect.element(choice(screen, 'View Any List', 'Inherit')).toBeChecked();
});

test('saves a field once it is left with a new value', async () => {
	const onSave = vi.fn(async () => {});
	const screen = render(RoleForm, { props: { initialValues: role, onSave } });

	await screen.getByLabelText('Role Name').click();
	await screen.getByLabelText('Role Description').click();
	expect(onSave).not.toHaveBeenCalled();

	await screen.getByLabelText('Role Description').fill('Cuts turfs.');
	await screen.getByLabelText('Role Name').click();
	await vi.waitFor(() =>
		expect(onSave).toHaveBeenCalledWith({ name: 'Organizer', description: 'Cuts turfs.' })
	);
});

test('does not save an empty name', async () => {
	const onSave = vi.fn(async () => {});
	const screen = render(RoleForm, { props: { initialValues: role, onSave } });
	await screen.getByLabelText('Role Name').fill('');
	await screen.getByLabelText('Role Description').click();
	await expect.element(screen.getByText('Enter a role name.')).toBeVisible();
	expect(onSave).not.toHaveBeenCalled();
});

test('shows why a save failed', async () => {
	const onSave = vi.fn(async () => {
		throw new Error('A role with that name already exists.');
	});
	const screen = render(RoleForm, { props: { initialValues: role, onSave } });
	await screen.getByLabelText('Role Name').fill('Canvasser');
	await screen.getByLabelText('Role Description').click();
	await expect.element(screen.getByText('A role with that name already exists.')).toBeVisible();
});

test('reports a switch being pressed', async () => {
	const onToggle = vi.fn();
	const screen = render(RoleForm, { props: { onToggle } });
	await screen.getByRole('radiogroup', { name: 'Access Map Editor' }).getByTitle('Allow').click();
	expect(onToggle).toHaveBeenCalledWith('map_editor.read', 'allow');
});

test('disables a setting while the one above it is denied', async () => {
	const screen = render(RoleForm, { props: { denied: ['member.read'] } });
	await expect.element(choice(screen, 'Kick Members', 'Allow')).toBeDisabled();
	await expect.element(choice(screen, 'Edit Any Bucket', 'Allow')).toBeEnabled();
});

test('locks a setting and its relatives while one is saving', async () => {
	const screen = render(RoleForm, {
		props: { permissions: ['bucket.read'], pending: ['bucket.read'] }
	});
	await expect.element(choice(screen, 'View Any Bucket', 'Deny')).toBeDisabled();
	await expect.element(choice(screen, 'Delete Any Bucket', 'Deny')).toBeDisabled();
	await expect.element(choice(screen, 'View Any List', 'Deny')).toBeEnabled();
});
