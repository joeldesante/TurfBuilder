import { render } from 'vitest-browser-svelte';
import { expect, test } from 'vitest';
import CreateReportPage from './CreateReportPage.svelte';

test('renders the heading', async () => {
	const { getByRole } = render(CreateReportPage);
	await expect.element(getByRole('heading', { name: 'Create a Report' })).toBeVisible();
});
