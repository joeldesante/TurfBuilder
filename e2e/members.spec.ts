import { test, expect } from './fixtures';
import { gotoHydrated } from './helpers';

// The members page: removing members.

function row(page: import('@playwright/test').Page, email: string) {
	return page.getByRole('row').filter({ hasText: email });
}

test.describe('removing members', () => {
	test('removing a member takes away their access', async ({ world, db }) => {
		const org = await world.createOrg();
		const volunteer = await world.createUser();
		await world.addMember(org, volunteer);
		const { page } = await world.as(org, 'admin');

		await gotoHydrated(page, `/o/${org.slug}/s/members`);
		await row(page, volunteer.email).getByRole('button', { name: 'Remove member' }).click();
		await expect(page.getByText('Member removed.')).toBeVisible();
		await expect(row(page, volunteer.email)).toHaveCount(0);

		const { rowCount } = await db.query(
			`SELECT 1 FROM auth.member WHERE organization_id = $1 AND user_id = $2`,
			[org.id, volunteer.id]
		);
		expect(rowCount).toBe(0);
		const gone = await world.signIn(volunteer);
		await gone.page.goto(`/o/${org.slug}`);
		await expect(gone.page).toHaveURL(/\/orgs$/);
	});

	test('staff cannot remove themselves', async ({ world }) => {
		const org = await world.createOrg();
		const admin = await world.as(org, 'admin');

		await gotoHydrated(admin.page, `/o/${org.slug}/s/members`);
		await row(admin.page, admin.user.email).getByRole('button', { name: 'Remove member' }).click();

		await expect(
			admin.page.getByText('You cannot remove yourself from the organization.')
		).toBeVisible();
		await expect(row(admin.page, admin.user.email)).toBeVisible();
	});

	test('the only owner cannot be removed', async ({ world }) => {
		const org = await world.createOrg();
		const admin = await world.as(org, 'admin');

		await gotoHydrated(admin.page, `/o/${org.slug}/s/members`);
		await row(admin.page, org.owner.email).getByRole('button', { name: 'Remove member' }).click();

		await expect(admin.page.getByText('This is the only owner.')).toBeVisible();
		await expect(row(admin.page, org.owner.email)).toBeVisible();
	});
});

test.describe('isolation', () => {
	test("another org's member ids answer 404, and nothing changes", async ({ world, db }) => {
		const org = await world.createOrg();
		const volunteer = await world.createUser();
		const memberId = await world.addMember(org, volunteer);
		const otherOrg = await world.createOrg();
		const otherAdmin = await world.as(otherOrg, 'admin');

		expect((await otherAdmin.request.delete(`/api/v1/members/${memberId}`)).status()).toBe(404);
		expect((await otherAdmin.request.delete(`/api/v1/members/${memberId}`)).status()).toBe(404);
		const { rowCount } = await db.query(`SELECT 1 FROM auth.member WHERE id = $1`, [memberId]);
		expect(rowCount).toBe(1);
	});
});
