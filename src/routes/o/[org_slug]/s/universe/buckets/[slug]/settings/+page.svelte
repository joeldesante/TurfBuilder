<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import BucketSettingsPage from '$pages/o/s/universe/buckets/settings/BucketSettingsPage.svelte';
	import { api, errorMessage } from '$lib/client/api';
	import type { BucketGrantee } from '$lib/shared/types/bucket-access.types';
	import type { PermissionState } from '$lib/shared/types/roles.types';

	const { data } = $props();

	async function handleRename(name: string) {
		try {
			await api(`/buckets/${data.bucket.id}`, { method: 'PATCH', body: { name } });
		} catch (e) {
			throw new Error(errorMessage(e, 'The bucket could not be renamed.'));
		}
		// The sidebar and every page title read the name from the layout.
		await invalidateAll();
	}

	const accessPath = (grantee: BucketGrantee) =>
		`/buckets/${data.bucket.id}/access/${grantee.type}/${grantee.id}`;

	async function handleSetPermission(grantee: BucketGrantee, key: string, state: PermissionState) {
		const path = `${accessPath(grantee)}/${key}`;
		if (state === 'inherit') await api(path, { method: 'DELETE' });
		else await api(path, { method: 'PUT', body: { effect: state } });
		await invalidateAll();
	}

	async function handleRemove(grantee: BucketGrantee) {
		await api(accessPath(grantee), { method: 'DELETE' });
		await invalidateAll();
	}

	async function handleDelete() {
		try {
			await api(`/buckets/${data.bucket.id}`, { method: 'DELETE' });
		} catch (e) {
			throw new Error(errorMessage(e, 'The bucket could not be deleted.'));
		}
		// The bucket's own pages are gone, so leave for the dashboard.
		await goto(`/o/${data.organization.slug}/s/`, { invalidateAll: true });
	}
</script>

<svelte:head>
	<title>Settings | {data.bucket.name} | {data.config?.application_name ?? 'TurfBuilder'}</title>
</svelte:head>

{#key data.bucket.id}
	<BucketSettingsPage
		bucketName={data.bucket.name}
		access={data.access}
		canRename={data.canRename}
		canDelete={data.canDelete}
		onRename={handleRename}
		onDelete={handleDelete}
		onSetPermission={handleSetPermission}
		onRemove={handleRemove}
	/>
{/key}
