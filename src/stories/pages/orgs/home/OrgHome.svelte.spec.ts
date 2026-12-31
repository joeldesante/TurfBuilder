import { render } from 'vitest-browser-svelte';
import { expect, test } from 'vitest';
import OrgHome from './OrgHome.svelte';

const props = { orgName: 'Friends of the Park', orgSlug: 'friends' };

test('links to the join page', async () => {
	const { getByRole } = render(OrgHome, { props });
	await expect
		.element(getByRole('link', { name: 'Begin Canvassing' }))
		.toHaveAttribute('href', '/o/friends/join');
});

test('links to the staff dashboard when the user can open it', async () => {
	const { getByRole } = render(OrgHome, { props: { ...props, canOpenDashboard: true } });
	await expect
		.element(getByRole('link', { name: 'Staff dashboard' }))
		.toHaveAttribute('href', '/o/friends/s');
});

test('has no staff dashboard button without access', async () => {
	const { getByRole } = render(OrgHome, { props });
	await expect.element(getByRole('link', { name: 'Staff dashboard' })).not.toBeInTheDocument();
});
