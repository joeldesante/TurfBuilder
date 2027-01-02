<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import MembersPage from './MembersPage.svelte';

	const { Story } = defineMeta({
		title: 'Pages/O/S/Members',
		component: MembersPage,
		tags: ['autodocs'],
		parameters: {
			layout: 'fullscreen',
			docs: {
				subtitle: 'Organization members management page for staff.'
			}
		}
	});

	const sampleMembers = [
		{
			id: '1',
			member_id: 'm1',
			name: 'Alice Johnson',
			email: 'alice@example.com',
			joined_at: new Date('2026-03-01T15:30:00Z'),
			account_created_at: new Date('2025-11-11T09:00:00Z'),
			roles: ['Administrator', 'Organizer'],
			last_active_day: '2026-12-30'
		},
		{
			id: '2',
			member_id: 'm2',
			name: 'Bob Smith',
			email: 'bob@example.com',
			joined_at: new Date('2026-03-02T15:30:00Z'),
			account_created_at: new Date('2025-11-12T09:00:00Z'),
			roles: ['Canvass Lead'],
			last_active_day: '2026-12-12'
		},
		{
			id: '3',
			member_id: 'm3',
			name: 'Carol White',
			email: 'carol@example.com',
			joined_at: new Date('2026-03-03T15:30:00Z'),
			account_created_at: new Date('2025-11-13T09:00:00Z'),
			roles: [],
			last_active_day: null
		}
	];

	const sampleLinks = [
		{ id: 'V1StGXR8_Z5jdHi6B-myT', created_at: '2026-03-01T00:00:00Z', expires_at: null },
		{
			id: 'abc123xyz_DEFGH456789',
			created_at: '2026-03-10T00:00:00Z',
			expires_at: '2026-04-10T00:00:00Z'
		}
	];

	async function noop() {}
</script>

<Story
	name="Default"
	args={{
		members: sampleMembers,
		inviteLinks: sampleLinks,
		slugInviteEnabled: false,
		orgSlug: 'north-west-philly-alliance',
		onRemove: noop,
		onCreateLink: noop,
		onRevokeLink: noop,
		onToggleSlugInvite: noop
	}}
/>

<Story
	name="Slug invite enabled"
	args={{
		members: sampleMembers,
		inviteLinks: sampleLinks,
		slugInviteEnabled: true,
		orgSlug: 'north-west-philly-alliance',
		onRemove: noop,
		onCreateLink: noop,
		onRevokeLink: noop,
		onToggleSlugInvite: noop
	}}
/>

<Story
	name="Empty"
	args={{
		members: [],
		inviteLinks: [],
		slugInviteEnabled: false,
		orgSlug: 'north-west-philly-alliance',
		onRemove: noop,
		onCreateLink: noop,
		onRevokeLink: noop,
		onToggleSlugInvite: noop
	}}
/>

<Story
	name="Second Page Of Many"
	args={{
		members: sampleMembers,
		totalCount: 1250,
		page: 2,
		pageSize: 100,
		inviteLinks: [],
		slugInviteEnabled: false,
		orgSlug: 'north-west-philly-alliance',
		onRemove: noop,
		onCreateLink: noop,
		onRevokeLink: noop,
		onToggleSlugInvite: noop
	}}
/>
