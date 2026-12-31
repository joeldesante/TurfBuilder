<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { toast } from 'svelte-sonner';
	import MemberPage from '$pages/o/s/members/MemberPage.svelte';
	import { api, errorMessage } from '$lib/client/api';

	const { data } = $props();
	const membersHref = $derived(`/o/${data.organization.slug}/s/members`);

	async function handleRemove() {
		try {
			await api(`/members/${data.member.member_id}`, { method: 'DELETE' });
		} catch (e) {
			toast.error(errorMessage(e, 'The member could not be removed.'));
			return;
		}
		toast.success('Member removed.');
		await goto(membersHref, { invalidateAll: true });
	}

	async function handleSetRole(roleId: string, assigned: boolean) {
		try {
			await api(`/roles/${roleId}/members/${data.member.member_id}`, {
				method: assigned ? 'PUT' : 'DELETE'
			});
		} catch (e) {
			toast.error(errorMessage(e, 'The role could not be changed.'));
			return;
		}
		await invalidateAll();
	}
</script>

<svelte:head>
	<title>{data.member.name} | {data.config?.application_name ?? 'TurfBuilder'}</title>
</svelte:head>

<MemberPage
	member={data.member}
	roleChoices={data.roleChoices}
	{membersHref}
	onRemove={handleRemove}
	onSetRole={handleSetRole}
/>
