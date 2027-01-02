<script module>
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import BulkActionBar from './BulkActionBar.svelte';

	const { Story } = defineMeta({
		title: 'Components/Actions/BulkActionBar',
		component: BulkActionBar,
		args: {
			count: 3,
			totalCount: 240,
			noun: 'contacts',
			onSelectAll: () => {},
			onClear: () => {},
			onDownload: () => {},
			onDelete: () => {}
		}
	});
</script>

<Story name="Some selected" />

<Story name="All selected" args={{ count: 240 }} />

<Story name="Downloading" args={{ downloading: true }} />
