<script lang="ts">
	import Switch from '$components/data-inputs/switch/Switch.svelte';

	interface Props {
		/** Shown on the row and used to name its switch. */
		label: string;
		description?: string;
		checked?: boolean;
		disabled?: boolean;
		/** Indents a setting that depends on the row above. @default false */
		sub?: boolean;
		onCheckedChange?: (checked: boolean) => void;
	}

	const {
		label,
		description,
		checked = false,
		disabled = false,
		sub = false,
		onCheckedChange
	}: Props = $props();
</script>

<!-- Every row is the same height, with or without a description, so switches space evenly. -->
<div
	data-sub={sub || undefined}
	class={[
		'relative flex min-h-14 items-center justify-between gap-4 rounded-lg bg-surface-container px-4 py-2',
		sub && '-mt-1.5 rounded-t-none pl-10'
	]}
>
	{#if sub}
		<!-- A curve from the row above into this one. -->
		<span
			aria-hidden="true"
			class="absolute -top-2 bottom-1/2 left-4 w-4 rounded-bl-lg border-b-2 border-l-2 border-outline"
		></span>
		<!-- Carries the line on to the next sub row; the group shows it when there is one. -->
		<span
			data-stem
			aria-hidden="true"
			class="absolute top-0 bottom-0 left-4 hidden border-l-2 border-outline"
		></span>
	{/if}
	<div>
		<p class={['text-sm', sub ? 'text-on-surface-subtle' : 'font-semibold']}>{label}</p>
		{#if description}
			<p class="text-xs text-on-surface-subtle">{description}</p>
		{/if}
	</div>
	<Switch aria-label={label} {checked} {disabled} {onCheckedChange} />
</div>
