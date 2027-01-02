/**
 * The organization a request acts in, as the caller sees it. `hooks.server.ts`
 * uses it to set `locals.organization` for /o/{slug} URLs. Kept apart from
 * organizations.service so the hook, which runs on every request, loads only
 * what it needs.
 */
/** The caller's view of an organization: what `locals.organization` holds. */
export type RequestOrganization = NonNullable<App.Locals['organization']>;

export interface OrgRow {
	id: string;
	name: string;
	slug: string;
	suspended_at: Date | null;
}
