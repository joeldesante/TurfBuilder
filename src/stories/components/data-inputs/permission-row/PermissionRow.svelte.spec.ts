import { render } from 'vitest-browser-svelte';
import { expect, test, vi } from 'vitest';
import PermissionRow from './PermissionRow.svelte';

test('shows the label and description and reports a change', async () => {
	const onChange = vi.fn();
	const screen = render(PermissionRow, {
		props: { label: 'View Any Bucket', description: 'All of them', onChange }
	});
	await expect.element(screen.getByText('All of them')).toBeVisible();
	await expect.element(screen.getByRole('radio', { name: 'Inherit' })).toBeChecked();
	await screen.getByTitle('Deny').click();
	expect(onChange).toHaveBeenCalledWith('deny');
});

test('can be disabled, or only refuse Allow', async () => {
	const screen = render(PermissionRow, { props: { label: 'Kick Members', noAllow: true } });
	await expect.element(screen.getByRole('radio', { name: 'Allow' })).toBeDisabled();
	await expect.element(screen.getByRole('radio', { name: 'Deny' })).toBeEnabled();
});
