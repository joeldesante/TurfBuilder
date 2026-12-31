<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import { fn } from 'storybook/test';
	import BucketAccess from './BucketAccess.svelte';

	const { Story } = defineMeta({
		title: 'Components/Data Inputs/BucketAccess',
		component: BucketAccess,
		args: { onSetPermission: fn(), onRemove: fn() }
	});

	const base = {
		type: 'role' as const,
		system_key: null,
		listed: true,
		editable: true,
		permissions: [] as string[],
		denied: [] as string[],
		inherited: [] as string[]
	};
</script>

<Story
	name="Default"
	args={{
		entries: [
			{ ...base, id: '1', name: 'Administrator', system_key: 'admin', editable: false },
			{ ...base, id: '2', name: 'Organizer', inherited: ['list.read'], denied: ['survey.read'] },
			{ ...base, id: '3', name: 'Volunteer', listed: false }
		]
	}}
/>
