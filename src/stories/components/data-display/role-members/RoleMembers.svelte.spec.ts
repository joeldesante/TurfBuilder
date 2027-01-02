import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import { expect, test, vi } from 'vitest';
import RoleMembers from './RoleMembers.svelte';

const person = {
	id: 'u1',
	member_id: 'm1',
	name: 'Person 1',
	email: 'p1@example.com',
	member_role: 'member',
	joined_at: '2026-03-04T12:00:00Z',
	account_created_at: '2026-01-02T12:00:00Z',
	roles: ['Organizer'],
	last_active_day: null,
	removable: true
};
const found = async () => ({ items: [person], totalCount: 150, page: 1, pageSize: 100 });
const memberHref = () => '/members/m1';

test('fetches the first page, then others without leaving', async () => {
	const load = vi.fn(found);
	const screen = render(RoleMembers, { props: { load, memberHref, onRemove: vi.fn() } });
	await expect.element(screen.getByRole('link', { name: 'Person 1', exact: true })).toBeVisible();
	await expect.element(screen.getByText('Member Since')).not.toBeInTheDocument();
	await screen.getByRole('button', { name: 'Next page' }).click();
	expect(load).toHaveBeenLastCalledWith({ page: 2, q: '', sort: 'name' });
});

test('removes a member from the role once confirmed, then reloads', async () => {
	const load = vi.fn(found);
	const onRemove = vi.fn(async () => {});
	const screen = render(RoleMembers, { props: { load, memberHref, onRemove } });
	await screen.getByRole('button', { name: 'More for Person 1' }).click();
	await page.getByRole('menuitem', { name: 'Remove from role' }).click();
	await page.getByRole('button', { name: 'Remove', exact: true }).click();
	await expect.poll(() => load.mock.calls.length).toBe(2);
	expect(onRemove).toHaveBeenCalledWith(person);
});

test('shows why the members could not be loaded', async () => {
	const load = async () => {
		throw new Error('nope');
	};
	const screen = render(RoleMembers, { props: { load, memberHref, onRemove: vi.fn() } });
	await expect.element(screen.getByRole('alert')).toBeVisible();
});

test('adds a member found by searching, then reloads', async () => {
	const load = vi.fn(async () => ({ ...(await found()), canAdd: true }));
	const loadCandidates = vi.fn(async () => ({
		items: [{ member_id: 'm2', name: 'Person 2', email: 'p2@example.com' }],
		more: false
	}));
	const onAdd = vi.fn(async () => {});
	const screen = render(RoleMembers, {
		props: { load, memberHref, onRemove: vi.fn(), loadCandidates, onAdd }
	});
	await screen.getByRole('button', { name: 'Add Member' }).click();
	await page.getByRole('dialog').getByRole('searchbox', { name: 'Search members' }).fill('p2');
	expect(loadCandidates).toHaveBeenLastCalledWith('p2');
	await page.getByRole('button', { name: /p2@example.com/ }).click();
	await expect.poll(() => load.mock.calls.length).toBe(2);
	expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ member_id: 'm2' }));
});
