<script lang="ts">
	import Button from '$components/actions/button/Button.svelte';
	import DownloadSimpleIcon from 'phosphor-svelte/lib/DownloadSimpleIcon';
	import TrashIcon from 'phosphor-svelte/lib/TrashIcon';

	interface Props {
		/** How many are selected. */
		count: number;
		/** How many there are to select. */
		totalCount: number;
		/** What is selected, in the plural. @default 'rows' */
		noun?: string;
		/** Selects every one, across pages. Shown while some are not selected. */
		onSelectAll?: () => void;
		onClear: () => void;
		/** Without it the Download CSV button is not shown. */
		onDownload?: () => void;
		/** Set while the download is being prepared. */
		downloading?: boolean;
		/** Without it the Delete button is not shown. */
		onDelete?: () => void;
	}

	const {
		count,
		totalCount,
		noun = 'rows',
		onSelectAll,
		onClear,
		onDownload,
		downloading = false,
		onDelete
	}: Props = $props();
</script>

<div
	role="toolbar"
	aria-label="Selected {noun}"
	class="flex flex-wrap items-center gap-2 rounded-lg border border-outline bg-surface-container px-3 py-2"
>
	<span class="text-sm font-medium tabular-nums text-on-surface" aria-live="polite">
		{count.toLocaleString()} selected
	</span>
	{#if onSelectAll && count < totalCount}
		<Button variant="ghost" size="sm" onclick={onSelectAll}>
			Select all {totalCount.toLocaleString()} matching
		</Button>
	{/if}
	<Button variant="ghost" size="sm" onclick={onClear}>Clear selection</Button>
	<div class="ml-auto flex gap-2">
		{#if onDownload}
			<Button variant="outline" size="sm" onclick={onDownload} loading={downloading}>
				<DownloadSimpleIcon />
				Download CSV
			</Button>
		{/if}
		{#if onDelete}
			<Button variant="destructive" size="sm" onclick={onDelete}>
				<TrashIcon />
				Delete
			</Button>
		{/if}
	</div>
</div>
