import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import { expect, test, vi } from 'vitest';
import MemberPage from './MemberPage.svelte';

const member = {
	...{
		name: 'Ada',
		username: 'ada99',
		email: 'ada@example.com',
		email_verified: true,
		image: null,
		two_factor_enabled: false,
		joined_at: new Date('2026-03-04T12:00:00Z'),
		account_created_at: new Date('2026-01-02T12:00:00Z'),
		roles: ['Organizer'],
		activity: [{ day: '2026-12-01', count: 4 }],
		canvassing: {
			doorAttempts: 42,
			contactsMade: 17,
			locationSuggestions: 3,
			editSuggestions: 1,
			turfs: [{ id: 't1', code: 'ABC123', joined_at: new Date('2026-04-01T12:00:00Z') }]
		}
	},
	removable: true
};
const props = { member, membersHref: '/o/x/s/members', onRemove: vi.fn(async () => {}) };

test('shows whether the email is verified and 2FA is on', async () => {
	const screen = render(MemberPage, {
		props: { ...props, member: { ...member, email_verified: false, two_factor_enabled: true } }
	});
	await expect.element(screen.getByRole('img', { name: 'Email Not Yet Verified' })).toBeVisible();
	await expect.element(screen.getByText('2FA enabled')).toBeVisible();
});

test('leaves out roles and turfs the viewer may not see', async () => {
	const screen = render(MemberPage, {
		props: {
			...props,
			member: { ...member, roles: null, canvassing: { ...member.canvassing, turfs: null } }
		}
	});
	await expect.element(screen.getByText('Assigned roles')).not.toBeInTheDocument();
	await expect.element(screen.getByText('ABC123')).not.toBeInTheDocument();
});

test('shows the username and email', async () => {
	const screen = render(MemberPage, { props });
	await expect.element(screen.getByText('ada99')).toBeVisible();
	await expect.element(screen.getByText('ada@example.com')).toBeVisible();
});

test('removes the member once confirmed', async () => {
	const onRemove = vi.fn(async () => {});
	const screen = render(MemberPage, { props: { ...props, onRemove } });
	await screen.getByRole('button', { name: 'Kick Member' }).click();
	expect(onRemove).not.toHaveBeenCalled();
	await page.getByRole('dialog').getByRole('button', { name: 'Kick Member' }).click();
	expect(onRemove).toHaveBeenCalledOnce();
});

test('offers no removal to someone who may not', async () => {
	const screen = render(MemberPage, {
		props: { ...props, member: { ...member, removable: false } }
	});
	await expect
		.element(screen.getByRole('button', { name: 'Kick Member' }))
		.not.toBeInTheDocument();
});

test('assigns a role from the menu beside the roles', async () => {
	const onSetRole = vi.fn(async () => {});
	const roleChoices = [
		{ id: 'r1', name: 'Organizer', assigned: true, changeable: true },
		{ id: 'r2', name: 'Canvasser', assigned: false, changeable: true }
	];
	const screen = render(MemberPage, { props: { ...props, roleChoices, onSetRole } });
	await screen.getByRole('button', { name: 'Assign roles' }).click();
	await expect
		.element(page.getByRole('menuitemcheckbox', { name: 'Organizer' }))
		.toHaveAttribute('aria-checked', 'true');
	await page.getByRole('menuitemcheckbox', { name: 'Canvasser' }).click();
	expect(onSetRole).toHaveBeenCalledWith('r2', true);
});

test('has no assign button when no role can be changed', async () => {
	const screen = render(MemberPage, { props });
	await expect
		.element(screen.getByRole('button', { name: 'Assign roles' }))
		.not.toBeInTheDocument();
});
