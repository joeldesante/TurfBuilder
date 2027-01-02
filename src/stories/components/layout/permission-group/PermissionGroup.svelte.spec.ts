import { render } from 'vitest-browser-svelte';
import { createRawSnippet } from 'svelte';
import { expect, test } from 'vitest';
import PermissionGroup from './PermissionGroup.svelte';

test('shows its rows', async () => {
	const children = createRawSnippet(() => ({ render: () => '<p>Rows</p>' }));
	const screen = render(PermissionGroup, { props: { children } });
	await expect.element(screen.getByText('Rows')).toBeVisible();
});
