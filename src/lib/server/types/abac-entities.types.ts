export class AbacResourceGrantee {
	constructor(
		public uuid: string,
		public type: 'user' | 'role',
		public authorizedActions: Array<string>
	) {}
}

export class AbacSubject {
	constructor(
		public uuid: string,
		public roles: Array<string>, // Array of UUID's
		/** The lowest weight among the roles held, so 0 is highest. Huge for someone with no ranked role. */
		public rank: number = Number.MAX_SAFE_INTEGER,
		/** Whether they own the organization. */
		public owner: boolean = false
	) {}
}

export class AbacResource {
	constructor(
		public uuid: string,
		public grantees: Array<AbacResourceGrantee>,
		/** Facts about the resource policies may test, such as `expired` on a turf. Empty for a type-level check. */
		public attributes: Map<string, unknown> = new Map()
	) {}
}
