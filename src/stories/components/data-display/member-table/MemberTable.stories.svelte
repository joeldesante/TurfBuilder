<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import MemberTable from './MemberTable.svelte';

	const { Story } = defineMeta({
		title: 'Components/Data Display/MemberTable',
		component: MemberTable,
		tags: ['autodocs']
	});

	const members = [
		{
			id: '1',
			member_id: 'm1',
			name: 'Ada Lovelace',
			email: 'ada@example.com',
			joined_at: new Date('2026-03-04T12:00:00Z'),
			account_created_at: new Date('2026-01-02T12:00:00Z'),
			roles: ['Administrator', 'Organizer'],
			last_active_day: '2026-12-01'
		}
	];
	const base = {
		title: 'All Members',
		members,
		totalCount: 1,
		page: 1,
		pageSize: 100,
		search: '',
		sort: 'name' as const,
		sortItems: [{ label: 'Name' }],
		memberHref: () => '#',
		empty: 'No members yet.',
		removeLabel: 'Remove member',
		removeDescription: 'They lose access.',
		onRemove: async () => {}
	};
</script>

<Story name="Default" args={base} />

<Story name="Empty" args={{ ...base, members: [], totalCount: 0 }} />
