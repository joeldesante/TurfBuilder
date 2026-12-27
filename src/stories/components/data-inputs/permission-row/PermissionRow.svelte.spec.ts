import { render } from 'vitest-browser-svelte';
import { expect, test, vi } from 'vitest';
import PermissionRow from './PermissionRow.svelte';

test('shows the label and description and reports a change', async () => {
	const onCheckedChange = vi.fn();
	const screen = render(PermissionRow, {
		props: { label: 'View Any Bucket', description: 'All of them', onCheckedChange }
	});
	await expect.element(screen.getByText('All of them')).toBeVisible();
	await screen.getByRole('switch', { name: 'View Any Bucket' }).click();
	expect(onCheckedChange).toHaveBeenCalledWith(true);
});

test('can be disabled', async () => {
	const screen = render(PermissionRow, { props: { label: 'Kick Members', disabled: true } });
	await expect.element(screen.getByRole('switch', { name: 'Kick Members' })).toBeDisabled();
});
