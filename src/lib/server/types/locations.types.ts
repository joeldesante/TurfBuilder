import type { AddressFields } from '$lib/schemas/address.schema';
import type { LocationFields } from '$lib/schemas/location.schema';
import type { z } from 'zod';
import type { ViewportSchema } from '$lib/server/services/contacts/locations.service';
import type { Page } from '$lib/shared/utils/pagination.util';

export interface LocationVersion {
	entityId: string;
	/** The contact version. */
	versionId: string;
	/** The address version the contact version is at. */
	addressId: string;
}

export interface LockedLocation {
	contactId: string;
	type: string;
	metadata: Record<string, unknown>;
	addressEntityId: string;
	addressId: string;
	address: AddressFields;
	fields: LocationFields;
}

export interface CurrentVersion extends LocationFields {
	id: string;
	entity_id: string;
}

// ---------------------------------------------------------------------------
// Canvasser corrections
//
// A canvasser cannot change the official dataset directly. A correction is
// parked in universe.location_edit_suggestion, in the flat shape the form
// sends, and becomes a new version of the location only on approval.
// ---------------------------------------------------------------------------

export interface EditTarget {
	/** The turf door the canvasser was looking at. */
	turfLocationId: string;
	orgEntityId: string;
}

export interface ProposalFields {
	name?: string | null;
	address_line_1?: string | null;
	address_line_2?: string | null;
	address_line_3?: string | null;
	city?: string | null;
	state_or_region?: string | null;
	postal_code?: string | null;
	country_code?: string | null;
	latitude?: number;
	longitude?: number;
	photo_keys?: string[];
	note?: string | null;
}

export interface PendingProposal {
	id: string;
	org_entity_id: string;
	turf_location_id: string | null;
	name: string | null;
	address_line_1: string | null;
	address_line_2: string | null;
	address_line_3: string | null;
	city: string | null;
	state_or_region: string | null;
	postal_code: string | null;
	country_code: string | null;
	latitude: number | null;
	longitude: number | null;
	photo_keys: string[];
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export interface OrgLocationRow {
	id: string;
	entity_id: string;
	name: string | null;
	address_line_1: string | null;
	address_line_2: string | null;
	city: string | null;
	state_or_region: string | null;
	postal_code: string | null;
	country_code: string | null;
	latitude: number | null;
	longitude: number | null;
	photo_keys: string[];
	suggestion_status: 'tentative' | 'approved' | null;
}

export type Viewport = z.infer<typeof ViewportSchema>;

export interface ImportResult {
	imported: number;
	skipped: number;
	errors: { row: number; reason: string }[];
}

export interface LocationsOverview extends Page<OrgLocationRow> {
	/** The box around every current location, or null when there are none. */
	bounds: { west: number; south: number; east: number; north: number } | null;
}

export interface LocationDetail {
	id: string;
	name: string | null;
	address_line_1: string | null;
	address_line_2: string | null;
	address_line_3: string | null;
	city: string | null;
	state_or_region: string | null;
	postal_code: string | null;
	country_code: string | null;
}
