<script module>
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import DuplicateSettings from './DuplicateSettings.svelte';

	const { Story } = defineMeta({
		title: 'Components/Universe/DuplicateSettings',
		component: DuplicateSettings,
		args: {
			options: [
				{ id: 'contact_id', name: 'Contact ID' },
				{ id: 'address', name: 'Address' },
				{ id: 'f1', name: 'Name' }
			],
			selected: ['contact_id', 'address', 'f1'],
			onDuplicate: 'skip',
			onMatchChange: () => {},
			onDuplicateChange: () => {}
		}
	});
</script>

<Story name="Matching" />

<Story name="Not checking" args={{ selected: [] }} />
