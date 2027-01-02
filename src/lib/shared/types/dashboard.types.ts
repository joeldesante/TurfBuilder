export interface DashboardProgress {
	/** Locations in scope: the bucket's filter matches, or every location in the universe. */
	total: number;
	/** Locations in scope with at least one visit. */
	visited: number;
	/** Locations in scope where someone talked to a canvasser at least once. */
	conversations: number;
	/** Visits to locations in scope, and how many of them reached someone. */
	visits: number;
	answeredVisits: number;
	/** Visits that reached someone in the last 30 days. */
	recentConversations: number;
}

export interface DashboardPoint {
	/** The location's entity id; stable across versions. */
	id: string;
	name: string | null;
	address: string | null;
	longitude: number;
	latitude: number;
	status: 'unvisited' | 'no-contact' | 'contacted';
	visits: number;
	/** ISO timestamp of the latest visit, or null. */
	lastVisitAt: string | null;
}
