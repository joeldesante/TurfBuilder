import type { MemberSort } from '$lib/shared/types/member-sort.types';
import type { Page } from '$lib/shared/utils/pagination.util';

export interface Role {
	id: string;
	name: string;
	description: string;
	/** Rank: the lower the number, the higher the role. */
	weight: number;
	system_key: 'admin' | 'everyone' | null;
	/** Whether the caller may change and move this role. */
	editable: boolean;
	/** Whether the caller may delete it. */
	deletable: boolean;
	/** Keys of ROLE_PERMISSIONS set to Allow. */
	permissions: string[];
	/** Keys set to Deny. A key in neither list is inherited. */
	denied: string[];
}

/** What a role says about one permission. */
export type PermissionState = 'allow' | 'inherit' | 'deny';

/** A role as its table row, before access is worked out. */
export type RoleRow = Omit<Role, 'editable' | 'deletable' | 'permissions' | 'denied'>;

/** Someone assigned a role, shaped like a row of the members page. */
export interface RoleMember {
	/** The user's id. */
	id: string;
	/** Their membership, which their page is addressed by. */
	member_id: string;
	name: string;
	email: string;
	/** better-auth's member role: owner, admin, or member. */
	member_role: string;
	joined_at: Date | string;
	account_created_at: Date | string;
	/** Their roles, highest first. */
	roles: string[] | null;
	/** YYYY-MM-DD, or null. */
	last_active_day: string | null;
	/** Whether the caller may take the role away from them. */
	removable: boolean;
}

/** Which of a role's members to fetch. */
export interface RoleMemberQuery {
	page: number;
	q: string;
	sort: MemberSort;
}

/** A role as offered for one member. */
export interface RoleChoice {
	id: string;
	name: string;
	/** Whether the member has it. */
	assigned: boolean;
	/** Whether the caller may switch that. */
	changeable: boolean;
}

/** What the caller may do on the roles page beyond any one role. */
export interface RoleAbilities {
	canCreate: boolean;
	/** Keys of ROLE_PERMISSIONS the caller holds, so may turn on. */
	grantable: string[];
}

/** A page of a role's members, and whether the caller may add to them. */
export type RoleMemberPage = Page<RoleMember> & { canAdd: boolean };

/** Members who could be given a role: the first matches, and whether there are more. */
export interface RoleCandidates {
	items: { member_id: string; name: string; email: string }[];
	more: boolean;
}
