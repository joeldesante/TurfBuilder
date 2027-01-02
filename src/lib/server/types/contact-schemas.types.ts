import type { FilterGroup } from '$lib/shared/types/filters.types';

/** What narrows a list of contacts, besides which schema it is for. */
export interface ContactListOptions {
	/** Text a contact's identifier or any of its values must contain, ignoring case. */
	search?: string | null;
	/** The filter editor's document. An empty group, or none, keeps every contact. */
	filters?: FilterGroup | null;
}

/** A contact with an address on the map, in the shape the map component takes. */
export interface ContactMarker {
	/** The contact's entity id. */
	id: string;
	name: string | null;
	address_line_1: string | null;
	city: string | null;
	latitude: number;
	longitude: number;
}
