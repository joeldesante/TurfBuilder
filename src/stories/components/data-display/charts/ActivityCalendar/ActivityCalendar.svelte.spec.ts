import { render } from 'vitest-browser-svelte';
import { expect, test } from 'vitest';
import ActivityCalendar from './ActivityCalendar.svelte';

test('draws a year of days up to the end date and shades the active ones', async () => {
	const { container } = render(ActivityCalendar, {
		props: { title: 'Activity', days: [{ day: '2026-12-30', count: 3 }], end: '2026-12-31' }
	});
	const day = (d: string) => container.querySelector(`rect[data-day="${d}"]`);
	await expect.poll(() => day('2026-12-30')?.getAttribute('fill')).toContain('var(--primary) 100%');
	expect(day('2026-12-31')?.getAttribute('fill')).toBe('var(--chart-seq-empty)');
	expect(day('2027-01-01')).toBeNull();
	// 52 full weeks, then Sunday to Thursday.
	expect(container.querySelectorAll('rect[data-day]')).toHaveLength(52 * 7 + 5);
});
