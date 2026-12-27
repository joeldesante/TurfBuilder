import { render } from 'vitest-browser-svelte';
import { expect, test, vi } from 'vitest';
import RoleForm from './RoleForm.svelte';

test('starts with the given values', async () => {
	const screen = render(RoleForm, {
		props: { initialValues: { name: 'Organizer', description: 'Manages turfs.' } }
	});
	await expect.element(screen.getByLabelText('Role Name')).toHaveValue('Organizer');
	await expect.element(screen.getByLabelText('Role Description')).toHaveValue('Manages turfs.');
});

test('asks for a name when it is left empty', async () => {
	const screen = render(RoleForm);
	await screen.getByLabelText('Role Name').click();
	await screen.getByLabelText('Role Description').click();
	await expect.element(screen.getByText('Enter a role name.')).toBeVisible();
});

test('create does not need View Any, update does', async () => {
	const onChange = vi.fn();
	const screen = render(RoleForm, { props: { onChange } });
	await expect.element(screen.getByRole('switch', { name: 'Edit Any Bucket' })).toBeDisabled();

	await screen.getByRole('switch', { name: 'Create New Buckets' }).click();
	expect(onChange.mock.lastCall?.[0].access.buckets).toEqual({
		read: false,
		create: true,
		update: false,
		delete: false
	});
});

test('turning off View Any turns off and disables every action', async () => {
	const screen = render(RoleForm);
	const manage = screen.getByRole('switch', { name: 'View Any Contact', exact: true });
	const remove = screen.getByRole('switch', { name: 'Delete Any Contact', exact: true });
	await manage.click();
	await remove.click();
	await manage.click();
	await expect.element(remove).not.toBeChecked();
	await expect.element(remove).toBeDisabled();
});

test('reports the map editor switch', async () => {
	const onChange = vi.fn();
	const screen = render(RoleForm, { props: { onChange } });
	await screen.getByRole('switch', { name: 'Access Map Editor' }).click();
	expect(onChange.mock.lastCall?.[0].map).toEqual({ editor: true, layers: false });
});

test('kicking members needs viewing them', async () => {
	const screen = render(RoleForm);
	const view = screen.getByRole('switch', { name: 'View Members' });
	const kick = screen.getByRole('switch', { name: 'Kick Members' });
	await expect.element(kick).toBeDisabled();
	await view.click();
	await kick.click();
	await view.click();
	await expect.element(kick).not.toBeChecked();
	await expect.element(kick).toBeDisabled();
});

test('the public slug invite needs organization invites', async () => {
	const screen = render(RoleForm);
	const invites = screen.getByRole('switch', { name: 'Manage Organization Invites' });
	const slug = screen.getByRole('switch', { name: 'Manage Public Slug Invite' });
	await expect.element(slug).toBeDisabled();
	await invites.click();
	await slug.click();
	await invites.click();
	await expect.element(slug).not.toBeChecked();
	await expect.element(slug).toBeDisabled();
});
