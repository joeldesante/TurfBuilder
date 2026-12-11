<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import InfraOverviewPage from './InfraOverviewPage.svelte';
	import { overview } from './fixtures';

	const { Story } = defineMeta({
		title: 'Pages/Infra/Overview',
		component: InfraOverviewPage,
		tags: ['autodocs'],
		parameters: {
			layout: 'fullscreen',
			docs: { subtitle: 'The infrastructure admin landing page: platform health, headline figures, and recent changes.' }
		}
	});
</script>

<Story name="Healthy" args={{ overview }} />

<Story
	name="Needs attention"
	args={{
		overview: {
			...overview,
			status: { mailConfigured: false, storageConfigured: true, failedEmails24h: 4, failedDocuments24h: 1 }
		}
	}}
/>

<Story name="No recent changes" args={{ overview: { ...overview, recentAudit: null } }} />

<Story name="New install" args={{ overview: { ...overview, users: 1, recentUsers: [], recentOrgs: [], growth: [], externalLinks: [] } }} />
