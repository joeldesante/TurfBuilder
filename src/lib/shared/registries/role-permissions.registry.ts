/**
 * Every switch on the roles page and the grant it stands for. A switch is on
 * when the role holds all of its actions on every resource of the type. No two
 * switches share an action, so turning one off never turns off another.
 */
export interface RolePermission {
	/** abac resource type. */
	type: string;
	/** Verbs granted on the type. */
	verbs: string[];
	/** A switch that must be on first; turning that one off turns this one off. */
	requires?: string;
}

const RESOURCE_TYPES = [
	'bucket',
	'contact',
	'contact_schema',
	'list',
	'turf',
	'survey',
	'script'
] as const;

export const ROLE_PERMISSIONS: Record<string, RolePermission> = {
	...Object.assign({}, ...RESOURCE_TYPES.map(resourcePermissions)),
	// Creating contacts is done by importing them.
	'contact_import.manage': {
		type: 'contact_import',
		verbs: ['create', 'read', 'update', 'delete']
	},
	'list.print': { type: 'list', verbs: ['print'] },
	'map_editor.read': { type: 'map_editor', verbs: ['read'] },
	'map_layer.manage': {
		type: 'map_layer',
		verbs: ['create', 'read', 'update', 'delete'],
		requires: 'map_editor.read'
	},
	'member.read': { type: 'member', verbs: ['read'] },
	'member.delete': { type: 'member', verbs: ['delete'], requires: 'member.read' },
	'invite_link.manage': { type: 'invite_link', verbs: ['create', 'read', 'delete'] },
	'invite_link.update': { type: 'invite_link', verbs: ['update'], requires: 'invite_link.manage' },
	'role.manage': { type: 'role', verbs: ['create', 'read', 'update', 'delete', 'assign'] }
};

/** Switches that are saved with another one and have none of their own. */
export const LINKED_PERMISSIONS: Record<string, string[]> = {
	'contact.create': ['contact_import.manage']
};

function resourcePermissions(type: string): Record<string, RolePermission> {
	const requires = `${type}.read`;
	return {
		[`${type}.create`]: { type, verbs: ['create'] },
		[`${type}.read`]: { type, verbs: ['read'] },
		[`${type}.update`]: { type, verbs: ['update'], requires },
		[`${type}.delete`]: { type, verbs: ['delete'], requires }
	};
}

export function isRolePermission(key: string): boolean {
	return Object.hasOwn(ROLE_PERMISSIONS, key);
}

/** The switches that depend on `key`. */
export function dependentsOf(key: string): string[] {
	return Object.keys(ROLE_PERMISSIONS).filter((k) => ROLE_PERMISSIONS[k].requires === key);
}
