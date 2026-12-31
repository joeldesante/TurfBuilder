<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import PermissionRow from './PermissionRow.svelte';

	const { Story } = defineMeta({
		title: 'Components/Data Inputs/PermissionRow',
		component: PermissionRow,
		tags: ['autodocs']
	});
</script>

<Story
	name="Default"
	args={{ label: 'View Any Bucket', description: 'Allows user to view all buckets' }}
/>

<Story
	name="Sub setting"
	args={{ label: 'Edit Any Bucket', sub: true, value: 'deny', disabled: true }}
/>
