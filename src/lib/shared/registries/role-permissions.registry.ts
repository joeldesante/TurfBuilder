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

const BUCKET_TYPES = ['bucket', 'list', 'turf', 'survey', 'script'];

/**
 * The permissions one bucket can set for itself: those about it and what is
 * kept in it. Creating buckets is not about any one of them.
 */
export const BUCKET_PERMISSIONS = Object.keys(ROLE_PERMISSIONS).filter(
	(key) => BUCKET_TYPES.includes(ROLE_PERMISSIONS[key].type) && key !== 'bucket.create'
);

/** The actions someone must not be denied for `action` to be of any use: View, for Edit and Delete. */
export function requiredActions(action: string): string[] {
	const [type, verb] = action.split(':');
	const needed = Object.values(ROLE_PERMISSIONS).find(
		(p) => p.type === type && p.verbs.includes(verb) && p.requires
	)?.requires;
	if (!needed) return [];
	const { type: neededType, verbs } = ROLE_PERMISSIONS[needed];
	return verbs.map((v) => `${neededType}:${v}`);
}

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
