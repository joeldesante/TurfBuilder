import { render } from 'vitest-browser-svelte';
import { expect, test } from 'vitest';
import UniverseMetricsPage from './UniverseMetricsPage.svelte';

test('renders the heading', async () => {
	const { getByRole } = render(UniverseMetricsPage, { props: { orgSlug: 'acme' } });
	await expect.element(getByRole('heading', { name: 'Metrics' })).toBeVisible();
});

test('links to the create report page', async () => {
	const { getByRole } = render(UniverseMetricsPage, { props: { orgSlug: 'acme' } });
	await expect
		.element(getByRole('link', { name: 'Create Report' }))
		.toHaveAttribute('href', '/o/acme/s/universe/metrics/new');
});
