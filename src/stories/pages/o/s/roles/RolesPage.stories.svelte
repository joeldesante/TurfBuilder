<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import RolesPage from './RolesPage.svelte';
	import type { Role } from '$lib/shared/types/roles.types';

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

	const role = (id: string, name: string, weight: number): Role => ({
		id,
		name,
		description: '',
		weight,
		system_key: null,
		editable: true,
		deletable: true,
		permissions: [],
		denied: []
	});
	const admin: Role = {
		...role('0', 'Administrator', 0),
		system_key: 'admin',
		editable: false,
		deletable: false
	};

	const actions = {
		onCreate: async () => role(crypto.randomUUID(), 'New role', 9),
		onUpdate: async () => {},
		onDelete: async () => {},
		onReorder: async () => {},
		memberHref: () => '#',
		onRemoveMember: async () => {},
		onLoadMembers: async () => ({ items: [], totalCount: 0, page: 1, pageSize: 100 }),
		onSetPermission: async () => {}
	};
</script>

<Story
	name="Default"
	args={{
		...actions,
		roles: [
			admin,
			role('1', 'Organizer', 1),
			role('2', 'Canvasser', 2),
			{ ...role('e', 'Everyone', 0), system_key: 'everyone', deletable: false }
		]
	}}
/>

<Story name="Only the admin role" args={{ ...actions, roles: [admin] }} />
