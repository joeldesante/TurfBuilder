import type { z } from 'zod';
import type { CreateTurfsSchema } from '$lib/server/services/lists/turfs.service';

export type CreateTurfsInput = z.infer<typeof CreateTurfsSchema>;

export interface CreatedTurf {
	id: string;
	code: string;
	list_id: string;
	survey_id: string | null;
	script_id: string | null;
	expires_at: string;
	created_at: string;
}

export interface ListTurf {
	id: string;
	code: string;
	created_at: string;
	expires_at: string;
	author: string;
	survey_name: string | null;
	bounds: string | null;
}

export interface ListLocation {
	record_id: string;
	record_source: string;
	name: string | null;
	address_line_1: string | null;
	city: string | null;
	state_or_region: string | null;
	postal_code: string | null;
	latitude: number;
	longitude: number;
	contact_made: boolean | null;
}

export interface TurfPreview {
	turf: { id: string; code: string; bounds: string | null };
	locations: {
		id: string;
		name: string | null;
		address_line_1: string | null;
		city: string | null;
		state_or_region: string | null;
		latitude: number;
		longitude: number;
		contact_made: boolean | null;
	}[];
}

export interface TurfReport {
	turf: {
		id: string;
		code: string;
		expires_at: string;
		created_at: string;
		author: string;
		survey_name: string | null;
		bounds: string | null;
		list_name: string;
		bucket_name: string;
	};
	locations: {
		turf_location_id: string;
		name: string | null;
		address_line_1: string | null;
		city: string | null;
		state_or_region: string | null;
		latitude: number | null;
		longitude: number | null;
		attempt_id: string | null;
		contact_made: boolean | null;
		attempt_note: string | null;
		attempted_at: string | null;
	}[];
	responses: {
		attempt_id: string;
		turf_location_id: string;
		question_id: string;
		question_text: string;
		question_type: string;
		order_index: number;
		response_value: string;
	}[];
}
