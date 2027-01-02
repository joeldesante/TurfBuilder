<script lang="ts">
	import { page } from '$app/stores';
	import { invalidateAll } from '$app/navigation';
	import MembersPage from '$pages/o/s/members/MembersPage.svelte';
	import { toast } from 'svelte-sonner';
	import { api, errorMessage } from '$lib/client/api';

	const { data } = $props();
	const orgSlug = $derived($page.params.org_slug!);
	const orgId = $derived(data.organization.id);

	// The members table does not show errors itself, so these report them as toasts.
	async function handleRemove(userIds: string[]) {
		// The page names members by user id; the API addresses the membership.
		const chosen = data.members.filter((m) => userIds.includes(m.id));
		let removed = 0;
		let failure: string | null = null;
		for (const { member_id } of chosen) {
			try {
				await api(`/members/${member_id}`, { method: 'DELETE' });
				removed++;
			} catch (e) {
				failure ??= errorMessage(e, 'The member could not be removed.');
			}
		}
		if (removed) toast.success(removed === 1 ? 'Member removed.' : `${removed} members removed.`);
		if (failure) toast.error(failure);
		await invalidateAll();
	}

	async function handleCreateLink(expiresAt: string | null) {
		await api(`/organizations/${orgId}/invite-links`, {
			method: 'POST',
			body: { expires_at: expiresAt }
		});
		await invalidateAll();
	}

	async function handleRevokeLink(id: string) {
		await api(`/invite-links/${encodeURIComponent(id)}`, { method: 'DELETE' });
		await invalidateAll();
	}

	async function handleToggleSlugInvite(enabled: boolean) {
		await api(`/organizations/${orgId}/slug-invite`, { method: 'PUT', body: { enabled } });
		await invalidateAll();
	}
</script>

<svelte:head>
	<title>Members | {data.config?.application_name ?? 'TurfBuilder'}</title>
</svelte:head>

<MembersPage
	members={data.members}
	search={data.search}
	sort={data.sort}
	totalCount={data.totalCount}
	page={data.page}
	pageSize={data.pageSize}
	inviteLinks={data.inviteLinks}
	slugInviteEnabled={data.slugInviteEnabled}
	{orgSlug}
	currentUserId={data.user.id}
	onRemove={handleRemove}
	onCreateLink={handleCreateLink}
	onRevokeLink={handleRevokeLink}
	onToggleSlugInvite={handleToggleSlugInvite}
/>
