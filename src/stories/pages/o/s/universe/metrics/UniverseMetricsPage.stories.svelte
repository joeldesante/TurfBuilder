<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import UniverseMetricsPage from './UniverseMetricsPage.svelte';

	const { Story } = defineMeta({
		title: 'Pages/O/S/Universe/Metrics',
		component: UniverseMetricsPage
	});
</script>

<Story name="Default" args={{ orgSlug: 'acme' }} />
