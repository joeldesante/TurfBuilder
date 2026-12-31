<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		/** The rows that belong together. */
		children: Snippet;
	}

	const { children }: Props = $props();
</script>

<!-- A row followed by a sub row squares off, so the two read as one block. -->
<div
	class="flex flex-col gap-1.5 [&>:has(+[data-sub])]:rounded-b-none [&>[data-sub]:has(+[data-sub])>[data-stem]]:block"
>
	{@render children()}
</div>
