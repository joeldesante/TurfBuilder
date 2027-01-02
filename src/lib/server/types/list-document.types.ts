/** A location row as the loader's queries return it; any part can be missing. */
export interface Row {
	name: string | null;
	address_line_1: string | null;
	city: string | null;
	state_or_region: string | null;
	postal_code: string | null;
	latitude: number | null;
	longitude: number | null;
}

export interface ListDocumentJob {
	orgId: string;
	documentId: string;
	listId: string;
	storageKey: string;
	/** IANA zone to print times in; the server's own zone when omitted. Replaced by the org setting in #183. */
	timeZone?: string;
}

export interface LocationRow {
	name: string | null;
	address_line_1: string | null;
	city: string | null;
	state_or_region: string | null;
	postal_code: string | null;
	latitude: number | null;
	longitude: number | null;
}

export type Boundary = GeoJSON.Polygon | GeoJSON.MultiPolygon;

export interface DocumentLocation {
	/** Position in its table, 1-based. Matches the marker label on the map. */
	number: number;
	name: string;
	address: string;
}

/** The data list-document.html renders. */
export type ListDocumentData = {
	list: { name: string };
	generatedAt: string;
	expires: { date: string; time: string; timezone: string };
	map?: string;
	locations: DocumentLocation[];
	turfs: { code: string; map?: string; locations: DocumentLocation[] }[];
};

/** What a run measured, logged with its outcome to show where time and memory went. */
export interface RunStats {
	locations?: number;
	turfs?: number;
	maps?: number;
	loadMs?: number;
	mapsMs?: number;
	pdfMs?: number;
	uploadMs?: number;
	pdfBytes?: number;
}

export type MapInput = {
	boundary?: Boundary;
	points: { latitude: number; longitude: number; label: string }[];
};
