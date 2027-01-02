<script lang="ts">
	import { page } from '$app/stores';
	import PersonProfilePage from '$pages/o/s/universe/people/PersonProfilePage.svelte';

	const { data } = $props();

	const backHref = `/o/${$page.params.org_slug}/s`;
</script>

<PersonProfilePage person={data.person} {backHref} />
