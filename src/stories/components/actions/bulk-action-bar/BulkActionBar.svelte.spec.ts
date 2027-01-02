import { describe, it, expect, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from '@vitest/browser/context';
import BulkActionBar from './BulkActionBar.svelte';

describe('BulkActionBar', () => {
	it('shows the count and offers all matching while some are left', async () => {
		const onSelectAll = vi.fn();
		render(BulkActionBar, { count: 3, totalCount: 240, onSelectAll, onClear: () => {} });

		await expect.element(page.getByText('3 selected')).toBeVisible();
		await page.getByRole('button', { name: 'Select all 240 matching' }).click();
		expect(onSelectAll).toHaveBeenCalled();
	});

	it('shows only the actions it is given', async () => {
		const onDelete = vi.fn();
		render(BulkActionBar, { count: 2, totalCount: 2, onClear: () => {}, onDelete });

		await expect
			.element(page.getByRole('button', { name: 'Download CSV' }))
			.not.toBeInTheDocument();
		await expect
			.element(page.getByRole('button', { name: /Select all/ }))
			.not.toBeInTheDocument();
		await page.getByRole('button', { name: 'Delete' }).click();
		expect(onDelete).toHaveBeenCalled();
	});
});
