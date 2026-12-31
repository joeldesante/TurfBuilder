import { render } from 'vitest-browser-svelte';
import { expect, test } from 'vitest';
import ReportCard from './ReportCard.svelte';

test('asks for a bucket first', async () => {
	const { getByRole, getByText } = render(ReportCard, {
		props: { buckets: [{ id: 'b1', name: 'Registered Voters' }] }
	});
	await expect.element(getByText(/Pick a bucket/)).toBeVisible();
	await expect.element(getByRole('button', { name: 'Source' })).toBeDisabled();
});
