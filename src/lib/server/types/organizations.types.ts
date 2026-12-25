export interface OrganizationInput {
	name: string;
	slug: string;
}

export interface Organization extends OrganizationInput {
	id: string;
	created_at: string;
}
