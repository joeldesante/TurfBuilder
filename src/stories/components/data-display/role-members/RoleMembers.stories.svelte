<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import RoleMembers from './RoleMembers.svelte';

	const { Story } = defineMeta({
		title: 'Components/Data Display/RoleMembers',
		component: RoleMembers,
		tags: ['autodocs']
	});

	const items = [
		{
			id: '1',
			member_id: 'm1',
			name: 'Ada Lovelace',
			email: 'ada@example.com',
			member_role: 'member',
			joined_at: '2026-03-04T12:00:00Z',
			account_created_at: '2026-01-02T12:00:00Z',
			roles: ['Organizer'],
			last_active_day: null,
			removable: true
		}
	];
	const rest = { memberHref: () => '#', onRemove: async () => {} };
</script>

<Story
	name="Default"
	args={{ ...rest, load: async () => ({ items, totalCount: 1, page: 1, pageSize: 100 }) }}
/>

<Story
	name="Empty"
	args={{ ...rest, load: async () => ({ items: [], totalCount: 0, page: 1, pageSize: 100 }) }}
/>
