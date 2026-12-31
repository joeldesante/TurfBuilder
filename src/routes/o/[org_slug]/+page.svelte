<script lang="ts">
	import OrgHome from '$pages/orgs/home/OrgHome.svelte';

	const { data } = $props();
</script>

<OrgHome
	orgName={data.organization?.name}
	orgSlug={data.organization?.slug}
	canOpenDashboard={data.canOpenDashboard}
/>
