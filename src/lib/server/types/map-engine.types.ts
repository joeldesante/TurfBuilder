export interface MapDimensions {
	width: number;
	height: number;
}

export interface MapDetails {
	/** Outline drawn over the map, typically a turf. */
	boundary?: GeoJSON.Polygon | GeoJSON.MultiPolygon;
	/** Drawn as dots, or as numbered markers when a point has a label. */
	points?: { longitude: number; latitude: number; label?: string }[];
	dark?: boolean;
}

export interface MapRenderer {
	/** Renders a static map framed to fit the boundary and points, as a JPEG. */
	render(dimensions: MapDimensions, details: MapDetails): Promise<Uint8Array>;
	/** Shuts down the browser; any render still running rejects. */
	close(): Promise<void>;
}
