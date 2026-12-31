<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import ActivityCalendar from './ActivityCalendar.svelte';

	const { Story } = defineMeta({
		title: 'Components/Data Display/Charts/ActivityCalendar',
		component: ActivityCalendar,
		tags: ['autodocs']
	});

	const days = Array.from({ length: 80 }, (_, i) => ({
		day: new Date(Date.UTC(2026, 11, 31) - i * 4 * 86_400_000).toISOString().slice(0, 10),
		count: (i % 9) + 1
	}));
</script>

<Story name="Default" args={{ title: 'Activity', days, end: '2026-12-31' }} />

<Story name="No activity" args={{ title: 'Activity', days: [], end: '2026-12-31' }} />
