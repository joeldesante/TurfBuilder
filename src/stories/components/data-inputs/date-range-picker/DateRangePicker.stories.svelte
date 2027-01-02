<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import DateRangePicker from './DateRangePicker.svelte';

	const { Story } = defineMeta({
		title: 'Components/Data Inputs/DateRangePicker',
		component: DateRangePicker
	});
</script>

<Story name="All time" args={{ 'aria-label': 'Date range' }} />
<Story name="Picked" args={{ 'aria-label': 'Date range', from: '2026-12-01', to: '2026-12-31' }} />
