export class AbacResourceGrantee {
	constructor(
		public uuid: string,
		public type: 'user' | 'role',
		public authorizedActions: Array<string>,
		/** Actions the grant takes away. */
		public deniedActions: Array<string> = [],
		/** Only counts inside one bucket. */
		public inBucket: boolean = false,
		/** About one resource rather than every one of its type. */
		public onResource: boolean = false
	) {}
}

export class AbacSubject {
	constructor(
		public uuid: string,
		public roles: Array<string>, // Array of UUID's
		/** The lowest weight among the roles held, so 0 is highest. Huge for someone with no ranked role. */
		public rank: number = Number.MAX_SAFE_INTEGER,
		/** Whether they own the organization. */
		public owner: boolean = false,
		/** Whether they hold the Administrator role. */
		public admin: boolean = false,
		/** Id of the role every member holds, or ''. */
		public everyone: string = ''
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
