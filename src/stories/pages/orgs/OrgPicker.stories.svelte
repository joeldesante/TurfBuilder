<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import OrgPicker from './OrgPicker.svelte';

	const { Story } = defineMeta({
		title: 'Pages/Orgs/OrgPicker',
		component: OrgPicker,
		tags: ['autodocs'],
		parameters: {
			layout: 'fullscreen',
			docs: {
				subtitle: 'Organization selection page listing the organizations the user belongs to.'
			}
		}
	});

	function noop() {}

	const organizations = [
		{ id: '1', name: 'North West Philly Alliance', slug: 'north-west-philly-alliance' },
		{ id: '2', name: 'South Side Organizers', slug: 'south-side-organizers' }
	];
</script>

<Story name="Default" args={{ organizations, onSelect: noop }} />

<Story name="With Create Button" args={{ organizations, allowCreation: true, onSelect: noop }} />
