/**
 * The staff search box: surveys, turfs, members, locations, and people whose
 * names (or codes, emails, addresses) match, five of each, limited to what the
 * caller may read.
 */

export interface SearchHit {
	id: string;
	title: string;
	subtitle: string;
	href: string;
}

export interface SearchResults {
	surveys: SearchHit[];
	turfs: SearchHit[];
	members: SearchHit[];
	locations: SearchHit[];
	people: SearchHit[];
}
