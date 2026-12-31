export interface TurfAccess {
	/** Not expired. */
	open: boolean;
	id: string;
	bounds: string | null;
}

export interface EditableSuggestion {
	mine: boolean;
	unreviewed: boolean;
	/** The turf has not expired. */
	open: boolean;
	current_version_id: string;
	bounds: string | null;
}

// ---------------------------------------------------------------------------
// Review by staff
// ---------------------------------------------------------------------------

export interface PendingSuggestion {
	id: string;
	entity_id: string;
	created_at: string;
	submitted_by: string | null;
	turf_code: string | null;
	name: string | null;
	address_line_1: string | null;
	address_line_2: string | null;
	city: string | null;
	state_or_region: string | null;
	postal_code: string | null;
	country_code: string | null;
	latitude: number;
	longitude: number;
	photo_keys: string[];
}

export interface PendingEdit {
	id: string;
	created_at: string;
	note: string | null;
	photo_keys: string[];
	submitted_by: string | null;
	turf_code: string | null;
	current_name: string | null;
	current_address_line_1: string | null;
	current_address_line_2: string | null;
	current_city: string | null;
	current_state_or_region: string | null;
	current_postal_code: string | null;
	current_country_code: string | null;
	name: string | null;
	address_line_1: string | null;
	address_line_2: string | null;
	city: string | null;
	state_or_region: string | null;
	postal_code: string | null;
	country_code: string | null;
	moves_pin: boolean;
	latitude: number | null;
	longitude: number | null;
}
