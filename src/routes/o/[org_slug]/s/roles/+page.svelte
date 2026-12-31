<script lang="ts">
	import RolesPage from '$pages/o/s/roles/RolesPage.svelte';
	import { api } from '$lib/client/api';
	import type { Page } from '$lib/shared/utils/pagination.util';
	import type { Role, RoleMember } from '$lib/shared/types/roles.types';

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
		api<Page<RoleMember>>(
			`/roles/${roleId}/members?${new URLSearchParams({ page: String(page), q, sort })}`
		)}
	memberHref={(member) => `/o/${data.organization.slug}/s/members/${member.member_id}`}
	onRemoveMember={(roleId, member) =>
		api(`/roles/${roleId}/members/${member.member_id}`, { method: 'DELETE' })}
	onSetPermission={(roleId, key, enabled) =>
		api(`/roles/${roleId}/permissions/${key}`, { method: enabled ? 'PUT' : 'DELETE' })}
/>
