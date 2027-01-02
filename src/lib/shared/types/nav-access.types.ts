/** Which staff pages the signed-in user can open, so the sidebar offers only those. */
export interface NavAccess {
	dashboard: boolean;
	createBucket: boolean;
	contacts: boolean;
	contactSchemas: boolean;
	mapEditor: boolean;
	metrics: boolean;
	members: boolean;
	roles: boolean;
	bucketFilters: boolean;
	bucketSettings: boolean;
	people: boolean;
	locations: boolean;
	scripts: boolean;
	surveys: boolean;
	lists: boolean;
}
