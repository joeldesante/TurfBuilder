import { render } from 'vitest-browser-svelte';
import { expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import BucketAccess from './BucketAccess.svelte';

const base = {
	type: 'role' as const,
	system_key: null,
	listed: true,
	editable: true,
	permissions: [] as string[],
	denied: [] as string[],
	inherited: [] as string[]
};
const entries = [
	{ ...base, id: '1', name: 'Organizer', inherited: ['list.read'] },
	{ ...base, id: '2', name: 'Volunteer', listed: false }
];
const handlers = () => ({
	onSetPermission: vi.fn(async () => {}),
	onRemove: vi.fn(async () => {})
});

test('lists those with access and says what they inherit', async () => {
	render(BucketAccess, { props: { entries, ...handlers() } });

	await expect.element(page.getByRole('button', { name: 'Organizer', exact: true })).toBeVisible();
	await expect
		.element(page.getByRole('button', { name: 'Volunteer', exact: true }))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByText('Allowed across the organization', { exact: true }))
		.toBeVisible();
});

test('adds a role from the list', async () => {
	render(BucketAccess, { props: { entries, ...handlers() } });

	await page.getByRole('button', { name: 'Add Role or Member' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Volunteer', exact: true }).click();

	await expect.element(page.getByRole('button', { name: 'Volunteer', exact: true })).toBeVisible();
});

test('saves a choice for the selected role', async () => {
	const props = handlers();
	render(BucketAccess, { props: { entries, ...props } });

	await page
		.getByRole('radiogroup', { name: 'View Lists' })
		.getByRole('radio', { name: 'Deny' })
		.click({ force: true });

	expect(props.onSetPermission).toHaveBeenCalledWith(
		{ type: 'role', id: '1' },
		'list.read',
		'deny'
	);
});

test('searches members by email', async () => {
	const member = { ...base, type: 'user' as const, listed: false };
	const people = [
		{ ...member, id: '3', name: 'Alice', email: 'alice@example.com' },
		{ ...member, id: '4', name: 'Bob', email: 'bob@example.com' }
	];
	render(BucketAccess, { props: { entries: [...entries, ...people], ...handlers() } });

	await page.getByRole('button', { name: 'Add Role or Member' }).click();
	await page.getByRole('searchbox', { name: 'Search roles and members' }).fill('bob@');

	await expect.element(page.getByRole('button', { name: /Bob/ })).toBeVisible();
	await expect.element(page.getByRole('button', { name: /Alice/ })).not.toBeInTheDocument();
});

test('offers no removal for someone allowed something across the organization', async () => {
	render(BucketAccess, { props: { entries, ...handlers() } });

	await expect
		.element(page.getByRole('button', { name: 'Remove Organizer from bucket' }))
		.not.toBeInTheDocument();
});

test("clears the bucket's settings for one who is only here because of them", async () => {
	const props = handlers();
	const only = [{ ...base, id: '5', name: 'Guests', permissions: ['list.read'] }];
	render(BucketAccess, { props: { entries: only, ...props } });

	await page.getByRole('button', { name: 'Remove Guests from bucket' }).click();
	expect(props.onRemove).not.toHaveBeenCalled();
	await page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click();

	expect(props.onRemove).toHaveBeenCalledWith({ type: 'role', id: '5' });
});
