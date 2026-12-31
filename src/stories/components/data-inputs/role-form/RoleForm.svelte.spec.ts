import { render } from 'vitest-browser-svelte';
import { expect, test, vi } from 'vitest';
import RoleForm from './RoleForm.svelte';

const role = { name: 'Organizer', description: 'Manages turfs.' };
const toggle = (name: string) => ({ name, exact: true });

test('starts with the given values and switches', async () => {
	const screen = render(RoleForm, {
		props: { initialValues: role, permissions: ['bucket.read'] }
	});
	await expect.element(screen.getByLabelText('Role Name')).toHaveValue('Organizer');
	await expect.element(screen.getByRole('switch', toggle('View Any Bucket'))).toBeChecked();
	await expect.element(screen.getByRole('switch', toggle('View Any List'))).not.toBeChecked();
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
	await screen.getByRole('switch', toggle('Access Map Editor')).click();
	expect(onToggle).toHaveBeenCalledWith('map_editor.read', true);
});

test('disables a setting until the one above it is on', async () => {
	const screen = render(RoleForm, { props: { permissions: ['member.read'] } });
	await expect.element(screen.getByRole('switch', toggle('Kick Members'))).toBeEnabled();
	await expect.element(screen.getByRole('switch', toggle('Edit Any Bucket'))).toBeDisabled();
});

test('locks a switch and its relatives while one is saving', async () => {
	const screen = render(RoleForm, {
		props: { permissions: ['bucket.read'], pending: ['bucket.read'] }
	});
	await expect.element(screen.getByRole('switch', toggle('View Any Bucket'))).toBeDisabled();
	await expect.element(screen.getByRole('switch', toggle('Delete Any Bucket'))).toBeDisabled();
	await expect.element(screen.getByRole('switch', toggle('View Any List'))).toBeEnabled();
});
