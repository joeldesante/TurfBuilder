import { render } from 'vitest-browser-svelte';
import { createRawSnippet } from 'svelte';
import { expect, test } from 'vitest';
import PermissionSection from './PermissionSection.svelte';

test('shows its title, description and content', async () => {
	const children = createRawSnippet(() => ({ render: () => '<p>Rows</p>' }));
	const screen = render(PermissionSection, {
		props: { title: 'Buckets', description: 'All buckets.', children }
	});
	await expect.element(screen.getByRole('heading', { name: 'Buckets' })).toBeVisible();
	await expect.element(screen.getByText('All buckets.')).toBeVisible();
	await expect.element(screen.getByText('Rows')).toBeVisible();
});
