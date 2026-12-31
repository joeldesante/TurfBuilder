<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import CreateReportPage from './CreateReportPage.svelte';

	const { Story } = defineMeta({
		title: 'Pages/O/S/Universe/Metrics/CreateReport',
		component: CreateReportPage
	});
</script>

<Story
	name="Default"
	args={{
		buckets: [
			{ id: 'b1', name: 'Registered Voters' },
			{ id: 'b2', name: 'Downtown Businesses' }
		]
	}}
/>
