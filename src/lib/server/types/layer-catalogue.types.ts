export interface Distribution {
	format?: string | null;
	mediaType?: string | null;
	accessURL?: string | null;
	downloadURL?: string | null;
}

export interface DataGovDataset {
	identifier?: string;
	slug?: string;
	title?: string;
	description?: string;
	publisher?: string;
	organization?: { organization_type?: string };
	dcat?: { distribution?: Distribution[] };
}

export interface CkanPackage {
	id?: string;
	name?: string;
	title?: string;
	notes?: string;
	resources?: { format?: string | null; url?: string | null }[];
}
