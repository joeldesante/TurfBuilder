<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import MemberPage from './MemberPage.svelte';

	const { Story } = defineMeta({
		title: 'Pages/Staff/Member',
		component: MemberPage,
		tags: ['autodocs'],
		parameters: { layout: 'fullscreen' }
	});

	const member = {
		name: 'Ada Lovelace',
		username: 'ada',
		email: 'ada@example.com',
		email_verified: true,
		image: null,
		two_factor_enabled: false,
		joined_at: new Date('2026-03-04T12:00:00Z'),
		account_created_at: new Date('2026-01-02T12:00:00Z'),
		roles: ['Organizer'],
		activity: [{ day: '2026-12-01', count: 4 }],
		canvassing: {
			doorAttempts: 42,
			contactsMade: 17,
			locationSuggestions: 3,
			editSuggestions: 1,
			turfs: [{ id: 't1', code: 'ABC123', joined_at: new Date('2026-04-01T12:00:00Z') }]
		}
	};
	const rest = {
		membersHref: '/o/test-org/s/members',
		onRemove: async () => {},
		onSetRole: async () => {},
		roleChoices: [{ id: 'r1', name: 'Organizer', assigned: true, changeable: true }]
	};
</script>

<Story name="Removable" args={{ ...rest, member: { ...member, removable: true } }} />

<Story name="View only" args={{ ...rest, member: { ...member, removable: false } }} />
