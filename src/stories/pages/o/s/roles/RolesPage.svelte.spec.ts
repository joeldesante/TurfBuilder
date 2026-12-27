import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import { expect, test } from 'vitest';
import RolesPage from './RolesPage.svelte';

const roles = [
	{ id: '2', name: 'Canvasser', description: 'Knocks doors.', weight: 2 },
	{ id: '1', name: 'Organizer', description: 'Manages turfs.', weight: 1 }
];

test('lists roles by weight, lowest number first', async () => {
	const screen = render(RolesPage, { props: { roles } });
	await expect.element(screen.getByRole('button', { name: 'Organizer' })).toBeVisible();
	const names = [...screen.container.querySelectorAll('button[aria-pressed]')].map((button) =>
		button.textContent?.trim()
	);
	expect(names).toEqual(['Administrator', 'Organizer', 'Canvasser']);
});

test('updates the sidebar as the name is typed', async () => {
	const screen = render(RolesPage, { props: { roles } });
	await screen.getByRole('button', { name: 'Organizer' }).click();
	await screen.getByLabelText('Role Name').fill('Field Lead');
	await expect.element(screen.getByRole('button', { name: 'Field Lead' })).toBeVisible();

	await screen.getByRole('button', { name: 'Canvasser' }).click();
	await screen.getByRole('button', { name: 'Field Lead' }).click();
	await expect.element(screen.getByLabelText('Role Name')).toHaveValue('Field Lead');
});

test('adds a role at the bottom and focuses its name', async () => {
	const screen = render(RolesPage, { props: { roles } });
	await screen.getByRole('button', { name: 'Add role' }).click();
	await expect.element(screen.getByLabelText('Role Name')).toHaveFocus();
	const names = [...screen.container.querySelectorAll('button[aria-pressed]')].map((button) =>
		button.textContent?.trim()
	);
	expect(names.at(-1)).toBe('Untitled role');
});

test('selects the top editable role on load', async () => {
	const screen = render(RolesPage, { props: { roles } });
	await expect.element(screen.getByLabelText('Role Name')).toHaveValue('Organizer');
	await expect
		.element(screen.getByRole('button', { name: 'Organizer' }))
		.toHaveAttribute('aria-pressed', 'true');
});

test('deletes the selected role once confirmed', async () => {
	const screen = render(RolesPage, { props: { roles } });
	await screen.getByRole('button', { name: 'Delete Role' }).click();
	const dialog = page.getByRole('dialog', { name: 'Are you sure?' });
	await dialog.getByRole('button', { name: 'Delete Role' }).click();
	await expect.element(screen.getByRole('button', { name: 'Organizer' })).not.toBeInTheDocument();
	await expect.element(screen.getByLabelText('Role Name')).toHaveValue('Canvasser');
});

test('keeps the role when the delete is cancelled', async () => {
	const screen = render(RolesPage, { props: { roles } });
	await screen.getByRole('button', { name: 'Delete Role' }).click();
	await page.getByRole('button', { name: 'Cancel' }).click();
	await expect.element(screen.getByRole('button', { name: 'Organizer' })).toBeVisible();
});
