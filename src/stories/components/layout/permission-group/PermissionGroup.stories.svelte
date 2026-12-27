<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import PermissionGroup from './PermissionGroup.svelte';
	import PermissionRow from '$components/data-inputs/permission-row/PermissionRow.svelte';

	const { Story } = defineMeta({
		title: 'Components/Layout/PermissionGroup',
		component: PermissionGroup,
		tags: ['autodocs']
	});
</script>

<Story name="Default" asChild>
	<PermissionGroup>
		<PermissionRow label="View Any Bucket" />
		<PermissionRow sub label="Edit Any Bucket" />
	</PermissionGroup>
</Story>
