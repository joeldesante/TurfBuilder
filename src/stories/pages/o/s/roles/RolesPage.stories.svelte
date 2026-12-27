<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import RolesPage from './RolesPage.svelte';

	const { Story } = defineMeta({
		title: 'Pages/O/S/Roles',
		component: RolesPage,
		tags: ['autodocs'],
		parameters: {
			layout: 'fullscreen',
			docs: {
				subtitle: 'Organization roles management page for staff.'
			}
		}
	});

	const sampleRoles = [
		{ id: '1', name: 'Organizer', description: 'Manages turfs, surveys and members.', weight: 1 },
		{ id: '2', name: 'Canvasser', description: 'Knocks doors and submits surveys.', weight: 2 }
	];
</script>

<Story name="Default" args={{ roles: sampleRoles }} />

<Story name="Empty" args={{ roles: [] }} />
