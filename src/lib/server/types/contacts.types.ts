/**
 * Contact writes. A contact is anything canvassed at an address (see
 * $lib/shared/contact-types for the kinds). It is versioned like the other
 * entities: universe.org_entity is the identity, universe.org_contact holds
 * one row per version, and an edit closes the current row and inserts a
 * successor.
 *
 * Every function expects to run inside withOrgTransaction (RLS is forced) and
 * still filters by org_id.
 */

export interface ContactFields {
	type: string;
	/** The address entity, which may be a unit. */
	addressEntityId: string;
	metadata: unknown;
	photoKeys?: string[];
}

export interface CurrentContact {
	id: string;
	entity_id: string;
	type: string;
	address_entity_id: string;
	metadata: Record<string, unknown>;
	photo_keys: string[];
}

/** A version being replaced, with the field its schema labels contacts by. */
export interface PreviousContactVersion {
	id: string;
	metadata: Record<string, unknown>;
	schema_id: string | null;
	identifier_field_id: string | null;
}
