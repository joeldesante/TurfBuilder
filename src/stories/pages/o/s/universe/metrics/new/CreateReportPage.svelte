<script lang="ts">
	import PageHeader from '$components/layout/fragments/page-header/PageHeader.svelte';
	import Button from '$components/actions/button/Button.svelte';
	import ReportCard from '$components/data-display/report-card/ReportCard.svelte';
	import type { ReportSource } from '$lib/client/report-source';

	interface Props {
		/** The buckets the user can view. */
		buckets?: { id: string; name: string }[];
		/** Where the cards get their data; replaced in stories and tests. */
		source?: ReportSource;
	}

	const { buckets = [], source }: Props = $props();

	let nextId = 1;
	let cards = $state([0]);
</script>

<PageHeader title="Create a Report" />

<div class="flex flex-col gap-6">
	{#each cards as id (id)}
		<ReportCard
			{buckets}
			{source}
			onRemove={cards.length > 1 ? () => (cards = cards.filter((card) => card !== id)) : undefined}
		/>
	{/each}

	<div>
		<Button variant="outline" onclick={() => cards.push(nextId++)}>+ Add another</Button>
	</div>
</div>
