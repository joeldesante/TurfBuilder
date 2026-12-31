export interface Role {
	id: string;
	name: string;
	description: string;
	/** Rank: the lower the number, the higher the role. */
	weight: number;
	system_key: 'admin' | null;
	/** Whether the caller may change, move or delete this role. */
	editable: boolean;
	/** Keys of ROLE_PERMISSIONS the role holds. */
	permissions: string[];
}

/** A role as its table row, before access is worked out. */
export type RoleRow = Omit<Role, 'editable' | 'permissions'>;
