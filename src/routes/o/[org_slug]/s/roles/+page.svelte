<script lang="ts">
	import RolesPage from '$pages/o/s/roles/RolesPage.svelte';
	import { api } from '$lib/client/api';
	import type { Role, RoleCandidates, RoleMemberPage } from '$lib/shared/types/roles.types';

	const { data } = $props();
	const org = $derived(`/organizations/${data.organizationId}`);
</script>

<svelte:head>
	<title>Roles | {data.config?.application_name ?? 'TurfBuilder'}</title>
</svelte:head>

<RolesPage
	roles={data.roles}
	canCreate={data.canCreate}
	grantable={data.grantable}
	onCreate={() => api<Role>(`${org}/roles`, { method: 'POST' })}
	onUpdate={(roleId, values) => api(`/roles/${roleId}`, { method: 'PATCH', body: values })}
	onDelete={(roleId) => api(`/roles/${roleId}`, { method: 'DELETE' })}
	onReorder={(role_ids) => api(`${org}/role-order`, { method: 'PUT', body: { role_ids } })}
	onLoadMembers={(roleId, { page, q, sort }) =>
		api<RoleMemberPage>(
			`/roles/${roleId}/members?${new URLSearchParams({ page: String(page), q, sort })}`
		)}
	onLoadCandidates={(roleId, q) =>
		api<RoleCandidates>(
			`/roles/${roleId}/members?${new URLSearchParams({ assigned: 'false', q })}`
		)}
	onAddMember={(roleId, member) =>
		api(`/roles/${roleId}/members/${member.member_id}`, { method: 'PUT' })}
	memberHref={(member) => `/o/${data.organization.slug}/s/members/${member.member_id}`}
	onRemoveMember={(roleId, member) =>
		api(`/roles/${roleId}/members/${member.member_id}`, { method: 'DELETE' })}
	onSetPermission={(roleId, key, state) =>
		api(
			`/roles/${roleId}/permissions/${key}`,
			state === 'inherit' ? { method: 'DELETE' } : { method: 'PUT', body: { effect: state } }
		)}
/>
