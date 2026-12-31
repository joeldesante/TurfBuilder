/** GET /api/v1/organization-slugs/[slug]. */
export interface OrganizationSlugAvailability {
	available: boolean;
}

/** An organization the signed-in user belongs to, as the org picker lists it. */
export interface OrganizationSummary {
	id: string;
	name: string;
	slug: string;
}
