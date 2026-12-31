<script lang="ts">
	import Button from '$components/actions/button/Button.svelte';
	import ArrowLeftIcon from 'phosphor-svelte/lib/ArrowLeftIcon';
	import SquaresFourIcon from 'phosphor-svelte/lib/SquaresFourIcon';

	interface Props {
		orgName?: string;
		orgSlug?: string;
		/** Whether the user may open the staff dashboard. */
		canOpenDashboard?: boolean;
	}

	const { orgName, orgSlug, canOpenDashboard = false }: Props = $props();
</script>

<Button href="/orgs" variant="ghost" size="sm" class="absolute left-4 top-4 gap-1">
	<ArrowLeftIcon size={14} />
	Organizations
</Button>

{#if canOpenDashboard}
	<Button href="/o/{orgSlug}/s" variant="ghost" size="sm" class="absolute right-4 top-4 gap-1">
		<SquaresFourIcon size={14} />
		Staff dashboard
	</Button>
{/if}

<div class="flex h-dvh items-center justify-center">
	<div class="text-center space-y-4">
		<h1 class="text-3xl font-bold">{orgName}</h1>
		<p class="text-secondary">You're about to start canvassing</p>
		<Button href="/o/{orgSlug}/join">Begin Canvassing</Button>
	</div>
</div>
