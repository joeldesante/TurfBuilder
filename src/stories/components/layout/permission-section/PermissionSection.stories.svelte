<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import PermissionSection from './PermissionSection.svelte';
	import PermissionRow from '$components/data-inputs/permission-row/PermissionRow.svelte';

	const { Story } = defineMeta({
		title: 'Components/Layout/PermissionSection',
		component: PermissionSection,
		tags: ['autodocs']
	});
</script>

<Story name="Default" asChild>
	<PermissionSection title="Map">
		<PermissionRow label="Access Map Editor" />
		<PermissionRow label="Manage Map Layers" />
	</PermissionSection>
</Story>
