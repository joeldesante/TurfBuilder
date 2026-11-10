<script lang="ts">
	import { cn } from '$lib/shared/utils/cn.util';
	import { RadioGroup as RadioGroupPrimitive } from 'bits-ui';
	import { WarningIcon } from 'phosphor-svelte';

	interface RadioItem {
		value: string;
		label: string;
		/** A line or two under the label explaining the choice. */
		description?: string;
		disabled?: boolean;
	}

	interface Props {
		label: string;
		value?: string;
		onValueChange?: (value: string) => void;
		items: RadioItem[];
		orientation?: 'vertical' | 'horizontal';
		requirement?: 'required' | 'optional' | 'none';
		helperText?: string;
		errors?: string[];
		dirty?: boolean;
		disabled?: boolean;
		required?: boolean;
		name?: string;
		loop?: boolean;
		class?: string;
		[key: string]: unknown;
	}

	let {
		label,
		value = $bindable(''),
		onValueChange,
		items,
		orientation = 'vertical',
		requirement = 'none',
		helperText,
		errors = [],
		dirty = false,
		disabled = false,
		required = false,
		name,
		loop = false,
		class: className = '',
		...restProps
	}: Props = $props();

	let groupId = `radio-group-${crypto.randomUUID().slice(0, 8)}`;
	let invalid = $derived(dirty && errors.length > 0);
	let helperId = $derived(helperText ? `${groupId}-helper` : undefined);
	let errorId = $derived(invalid ? `${groupId}-error` : undefined);

	let computedClass = $derived(cn('flex flex-col space-y-2', className));

	let listClass = $derived(
		['flex', orientation === 'vertical' ? 'flex-col gap-3' : 'flex-row flex-wrap gap-5']
			.filter(Boolean)
			.join(' ')
	);
</script>

<fieldset
	class={computedClass}
	aria-describedby={[errorId, helperId].filter(Boolean).join(' ') || undefined}
	{disabled}
	{...restProps}
>
	<legend class="text-sm font-medium text-on-surface">
		{label}
		{#if requirement === 'required'}
			<span class="text-error text-xs font-normal">*</span>
		{:else if requirement === 'optional'}
			<span class="text-on-surface-subtle text-xs font-normal ml-1">Optional</span>
		{/if}
	</legend>

	{#if helperText}
		<p id={helperId} class="text-xs text-on-surface-subtle">{helperText}</p>
	{/if}

	<RadioGroupPrimitive.Root
		bind:value
		{onValueChange}
		{disabled}
		{required}
		{name}
		{loop}
		{orientation}
	>
		<div class={listClass}>
			{#each items as item (item.value)}
				{@const itemId = `${groupId}-${item.value}`}
				{@const descriptionId = item.description ? `${itemId}-description` : undefined}
				<div
					class={['inline-flex gap-2', item.description ? 'items-start' : 'items-center'].join(' ')}
				>
					<RadioGroupPrimitive.Item
						id={itemId}
						value={item.value}
						disabled={item.disabled}
						aria-describedby={descriptionId}
						class={[
							item.description && 'mt-0.5',
							'size-5 shrink-0 rounded-full border inline-flex items-center justify-center cursor-pointer',
							'focus-visible:outline-2 focus-visible:outline-offset-2',
							'disabled:opacity-50 disabled:cursor-not-allowed',
							invalid ? 'border-error focus-visible:outline-error' : 'border-outline',
							'data-[state=checked]:border-primary'
						]
							.filter(Boolean)
							.join(' ')}
					>
						{#snippet children({ checked })}
							{#if checked}
								<span class="size-2.5 rounded-full bg-primary"></span>
							{/if}
						{/snippet}
					</RadioGroupPrimitive.Item>
					<div class="flex flex-col gap-0.5">
						<label
							for={itemId}
							class={[
								'text-sm text-on-surface select-none',
								item.disabled || disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
							]
								.filter(Boolean)
								.join(' ')}
						>
							{item.label}
						</label>
						{#if item.description}
							<p id={descriptionId} class="text-xs text-on-surface-subtle">{item.description}</p>
						{/if}
					</div>
				</div>
			{/each}
		</div>
	</RadioGroupPrimitive.Root>

	{#if invalid}
		<div id={errorId} role="alert" class="text-xs text-error flex items-center gap-1">
			<WarningIcon />
			{#each errors as error}
				<p>{error}</p>
			{/each}
		</div>
	{/if}
</fieldset>
