import type { z } from 'zod';
import type { VisitSchema } from '$lib/server/services/canvassing/canvass.service';

export interface TurfMapDoor {
	id: string;
	location_name: string;
	latitude: number;
	longitude: number;
	street: string | null;
	street_2: string | null;
	locality: string | null;
	postcode: string | null;
	region: string | null;
	country: string | null;
	entity_id: string;
	is_tentative: boolean;
	is_mine: boolean;
	has_pending_edit: boolean;
	visited: boolean;
	contact_made: boolean | null;
}

export interface TurfMap {
	turfId: string;
	locations: TurfMapDoor[];
	center: { lat: number; lng: number };
	bounds: GeoJSON.Polygon | GeoJSON.MultiPolygon | null;
	canSuggest: boolean;
}

export interface DoorStatus {
	id: string;
	visited: boolean;
	contact_made: boolean | null;
}

export interface DoorPage {
	turfId: string;
	/** Blank, not null, where the door has no value: the survey screen shows them as text. */
	location: {
		location_name: string;
		street: string;
		locality: string;
		postcode: string;
		region: string;
	};
	scriptContents: string | null;
	existingContactMade: boolean | null;
	existingAttemptNote: string;
	surveyId: string | null;
	questions: {
		id: string;
		question_text: string;
		question_type: string;
		order_index: number;
		choices: string[];
	}[];
	responses: { survey_question_id: string; response_value: string }[];
}

export type VisitInput = z.infer<typeof VisitSchema>;
