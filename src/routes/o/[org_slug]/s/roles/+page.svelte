<script lang="ts">
	import RolesPage from '$pages/o/s/roles/RolesPage.svelte';

	const { data } = $props();

	// Fake data for testing only; remove before committing.
	const fakeRoles = [
		{ id: '2', name: 'Organizer', description: 'Manages turfs, surveys and members.', weight: 1 },
		{ id: '3', name: 'Field Lead', description: 'Assigns turfs and reviews responses.', weight: 2 },
		{
			id: '4',
			name: 'Data Manager',
			description: 'Imports and edits locations and lists.',
			weight: 3
		},
		{ id: '5', name: 'Canvasser', description: 'Knocks doors and submits surveys.', weight: 4 },
		{ id: '6', name: 'Viewer', description: 'Reads data without making changes.', weight: 5 }
	];
</script>

<svelte:head>
	<title>Roles | {data.config?.application_name ?? 'TurfBuilder'}</title>
</svelte:head>

<RolesPage roles={fakeRoles} />
