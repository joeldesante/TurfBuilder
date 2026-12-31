import { render } from 'vitest-browser-svelte';
import { expect, test } from 'vitest';
import DateRangePicker from './DateRangePicker.svelte';

test('says all time until two dates are picked', async () => {
	const { getByRole } = render(DateRangePicker, { props: { 'aria-label': 'Date range' } });
	await expect.element(getByRole('button', { name: 'Date range' })).toHaveTextContent('All time');
});
