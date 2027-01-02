<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import OrgHome from './OrgHome.svelte';

	const { Story } = defineMeta({
		title: 'Pages/Orgs/OrgHome',
		component: OrgHome,
		tags: ['autodocs'],
		parameters: {
			layout: 'fullscreen',
			docs: { subtitle: "An organization's landing page, where canvassing starts." }
		}
	});
</script>

<Story name="Default" args={{ orgName: 'Friends of the Park', orgSlug: 'friends' }} />

<Story
	name="With Staff Dashboard"
	args={{ orgName: 'Friends of the Park', orgSlug: 'friends', canOpenDashboard: true }}
/>
