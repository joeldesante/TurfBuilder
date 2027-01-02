import { describe, it, expect, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from '@vitest/browser/context';
import DuplicateSettings from './DuplicateSettings.svelte';

const options = [
	{ id: 'address', name: 'Address' },
	{ id: 'f1', name: 'Name' }
];
const props = { options, onDuplicate: 'skip' as const, onDuplicateChange: () => {} };

describe('DuplicateSettings', () => {
	it('reports the checked fields in the order offered', async () => {
		const onMatchChange = vi.fn();
		render(DuplicateSettings, { ...props, selected: ['f1'], onMatchChange });

		await page.getByRole('checkbox', { name: 'Address' }).click();

		expect(onMatchChange).toHaveBeenCalledWith(['address', 'f1']);
	});

	it('asks nothing about matches when nothing is checked', async () => {
		render(DuplicateSettings, { ...props, selected: [], onMatchChange: () => {} });

		await expect.element(page.getByText(/every row is added/)).toBeVisible();
		await expect.element(page.getByText('When a row matches')).not.toBeInTheDocument();
	});
});
