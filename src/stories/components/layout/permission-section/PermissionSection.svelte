<script lang="ts">
	import type { Snippet } from 'svelte';
	import Separator from '$components/layout/fragments/separator/Separator.svelte';

	interface Props {
		title: string;
		description?: string;
		/** A main heading rather than one inside another section. @default false */
		main?: boolean;
		/** Groups of rows, or further sections. */
		children: Snippet;
	}

	const { title, description, main = false, children }: Props = $props();
</script>

<section class="flex flex-col gap-3">
	<div>
		{#if main}
			<Separator label={title} />
		{:else}
			<h5 class="text-base font-bold text-primary">{title}</h5>
		{/if}
		{#if description}
			<p class="text-xs text-on-surface-subtle">{description}</p>
		{/if}
	</div>
	<div class="flex flex-col gap-6">
		{@render children()}
	</div>
</section>
