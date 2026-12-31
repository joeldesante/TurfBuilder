<script lang="ts">
	import CreateReportPage from '$pages/o/s/universe/metrics/new/CreateReportPage.svelte';

	const { data } = $props();
</script>

<CreateReportPage buckets={data.buckets} />
