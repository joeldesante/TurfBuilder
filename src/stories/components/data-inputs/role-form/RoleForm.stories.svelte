<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import RoleForm from './RoleForm.svelte';

	const { Story } = defineMeta({
		title: 'Components/Data Inputs/RoleForm',
		component: RoleForm,
		tags: ['autodocs']
	});
</script>

<Story name="Empty" />

<Story
	name="Filled"
	args={{ initialValues: { name: 'Organizer', description: 'Manages turfs and surveys.' } }}
/>
