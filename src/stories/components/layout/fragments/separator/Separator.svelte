<script lang="ts">
	import { Separator } from 'bits-ui';

	interface Props {
		orientation?: 'horizontal' | 'vertical';
		decorative?: boolean;
		/** Heading text set into a horizontal line. */
		label?: string;
	}

	const { orientation = 'horizontal', decorative = true, label }: Props = $props();
</script>

{#snippet line()}
	<Separator.Root
		{orientation}
		{decorative}
		class="bg-outline-subtle shrink-0 data-[orientation=horizontal]:h-px data-[orientation=vertical]:h-full data-[orientation=horizontal]:w-full data-[orientation=vertical]:w-[1px]"
	/>
{/snippet}

{#if label}
	<div class="mt-8 flex items-center gap-3">
		<div class="flex-1">{@render line()}</div>
		<h4
			class="shrink-0 select-none text-xs font-bold uppercase tracking-wide text-on-surface-subtle"
		>
			{label}
		</h4>
		<div class="flex-1">{@render line()}</div>
	</div>
{:else}
	{@render line()}
{/if}
