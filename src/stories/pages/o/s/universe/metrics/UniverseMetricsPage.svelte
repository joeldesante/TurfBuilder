<script lang="ts">
	import PageHeader from '$components/layout/fragments/page-header/PageHeader.svelte';
	import Button from '$components/actions/button/Button.svelte';

	interface Props {
		orgSlug: string;
	}

	const { orgSlug }: Props = $props();
</script>

<PageHeader title="Metrics">
	{#snippet actions()}
		<Button href={`/o/${orgSlug}/s/universe/metrics/new`}>Create Report</Button>
	{/snippet}
</PageHeader>
