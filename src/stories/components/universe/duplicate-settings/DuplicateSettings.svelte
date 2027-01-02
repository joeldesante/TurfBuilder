<script lang="ts">
	import Checkbox from '$components/data-inputs/checkbox/Checkbox.svelte';
	import Dropdown from '$components/data-inputs/dropdown/Dropdown.svelte';

	interface Props {
		/** What rows can be matched on. */
		options: { id: string; name: string }[];
		/** The ids of the chosen options. None means duplicates are not checked for. */
		selected: string[];
		/** What happens to a row that matches. */
		onDuplicate: 'skip' | 'update';
		onMatchChange: (selected: string[]) => void;
		onDuplicateChange: (onDuplicate: 'skip' | 'update') => void;
	}

	const { options, selected, onDuplicate, onMatchChange, onDuplicateChange }: Props = $props();

	const toggle = (id: string, checked: boolean) =>
		onMatchChange(
			options.map((o) => o.id).filter((o) => (o === id ? checked : selected.includes(o)))
		);
</script>

<fieldset class="flex flex-col gap-2">
	<legend class="mb-1 text-sm font-medium text-on-surface">Find duplicates by</legend>
	<div class="flex flex-wrap gap-x-4 gap-y-2">
		{#each options as option (option.id)}
			<Checkbox
				checked={selected.includes(option.id)}
				onCheckedChange={(checked) => toggle(option.id, checked)}
			>
				{option.name}
			</Checkbox>
		{/each}
	</div>
	<p class="text-sm text-on-surface-subtle">
		{#if selected.length === 0}
			Nothing is checked, so every row is added as a new contact.
		{:else if selected.includes('contact_id')}
			A row matches the contact with its ID. A row without one matches when the other checked
			fields are all the same.
		{:else}
			A row matches a contact when every checked field is the same.
		{/if}
	</p>
	{#if selected.length > 0}
		<div class="flex flex-wrap items-center gap-3">
			<span class="text-sm text-on-surface">When a row matches</span>
			<Dropdown
				class="w-64 max-w-full"
				aria-label="When a row matches"
				items={[
					{ value: 'skip', label: 'Skip the row' },
					{ value: 'update', label: 'Update the contact' }
				]}
				value={onDuplicate}
				onValueChange={(value: string) => onDuplicateChange(value === 'update' ? 'update' : 'skip')}
			/>
		</div>
	{/if}
</fieldset>
