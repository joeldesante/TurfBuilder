/**
 * The entity page: one person or location, current or at a given version.
 * A location version is shown at the address its contact was at then: the
 * address version in force when the contact version was made.
 */

export interface PersonRecord {
	id: string;
	entity_id: string;
	first_name: string | null;
	middle_name: string | null;
	last_name: string | null;
	suffix: string | null;
	preferred_name: string | null;
	dob: string | null;
	phone: string | null;
	email: string | null;
	gender: string | null;
	valid_to: string | null;
}

export interface LocationRecord {
	id: string;
	entity_id: string;
	name: string | null;
	address_line_1: string | null;
	address_line_2: string | null;
	address_line_3: string | null;
	city: string | null;
	state_or_region: string | null;
	postal_code: string | null;
	country_code: string | null;
	valid_to: string | null;
}

export type EntityView =
	| { entityType: 'person'; entityId: string; record: PersonRecord; isOutdated: boolean }
	| { entityType: 'location'; entityId: string; record: LocationRecord; isOutdated: boolean };
