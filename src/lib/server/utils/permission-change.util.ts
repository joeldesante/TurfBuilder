import { ROLE_PERMISSIONS, dependentsOf } from '$lib/shared/registries/role-permissions.registry';
import type { PermissionState } from '$lib/shared/types/roles.types';

/** The actions a grant row allows and denies. */
interface Stored {
	actions?: string[];
	denied?: string[];
}

/** A permission as the actions it stands for. */
export function actionsOf(key: string): string[] {
	const { type, verbs } = ROLE_PERMISSIONS[key];
	return verbs.map((verb) => `${type}:${verb}`);
}

/**
 * The facts policies.toml judges setting `keys` to `state` by. `changed` are the
 * rows being set; `kept` are all the grantee's rows that will count afterwards.
 *
 * Allowing gives the actions out. So does lifting a Deny, along with anything
 * already allowed that was waiting on the permission, such as Edit on View.
 */
export function permissionChange(
	keys: string[],
	state: PermissionState,
	changed: Stored[],
	kept: Stored[]
): { gives: string[]; parent_denied: boolean } {
	const denied = new Set(changed.flatMap((row) => row.denied ?? []));
	const allowed = new Set(kept.flatMap((row) => row.actions ?? []));
	const isDenied = (key: string) => actionsOf(key).some((action) => denied.has(action));

	const lifted = state === 'inherit' ? keys.filter(isDenied) : [];
	const given = state === 'allow' ? keys : lifted;
	const waiting = lifted
		.flatMap(dependentsOf)
		.flatMap(actionsOf)
		.filter((action) => allowed.has(action));

	return {
		gives: [...new Set([...given.flatMap(actionsOf), ...waiting])],
		parent_denied:
			state !== 'deny' &&
			keys.some((key) => {
				const { requires } = ROLE_PERMISSIONS[key];
				return !!requires && isDenied(requires);
			})
	};
}
