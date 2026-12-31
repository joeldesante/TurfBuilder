<script lang="ts">
	import CheckIcon from 'phosphor-svelte/lib/CheckIcon';
	import MinusIcon from 'phosphor-svelte/lib/MinusIcon';
	import XIcon from 'phosphor-svelte/lib/XIcon';
	import type { PermissionState } from '$lib/shared/types/roles.types';

	interface Props {
		/** Shown on the row and used to name its choices. */
		label: string;
		description?: string;
		value?: PermissionState;
		disabled?: boolean;
		/** Keeps Allow from being chosen, leaving the other two. */
		noAllow?: boolean;
		/** Indents a setting that depends on the row above. @default false */
		sub?: boolean;
		onChange?: (value: PermissionState) => void;
	}

	const {
		label,
		description,
		value = 'inherit',
		disabled = false,
		noAllow = false,
		sub = false,
		onChange
	}: Props = $props();

	const name = $props.id();

	const choices = [
		{
			value: 'deny',
			label: 'Deny',
			icon: XIcon,
			on: 'has-checked:bg-error has-checked:text-on-error'
		},
		{
			value: 'inherit',
			label: 'Inherit',
			icon: MinusIcon,
			on: 'has-checked:bg-surface-container-high'
		},
		{
			value: 'allow',
			label: 'Allow',
			icon: CheckIcon,
			on: 'has-checked:bg-primary has-checked:text-on-primary'
		}
	] as const;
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
	<div
		role="radiogroup"
		aria-label={label}
		class="flex shrink-0 overflow-hidden rounded-md border border-outline-subtle"
	>
		{#each choices as choice (choice.value)}
			{@const off = disabled || (noAllow && choice.value === 'allow' && value !== 'allow')}
			<label
				title={choice.label}
				class={[
					'flex size-8 items-center justify-center has-focus-visible:outline-2',
					off ? 'opacity-50' : 'cursor-pointer',
					choice.on
				]}
			>
				<input
					type="radio"
					class="sr-only"
					{name}
					value={choice.value}
					aria-label={choice.label}
					checked={value === choice.value}
					disabled={off}
					onchange={() => onChange?.(choice.value)}
				/>
				<choice.icon class="size-4" aria-hidden="true" />
			</label>
		{/each}
	</div>
</div>
