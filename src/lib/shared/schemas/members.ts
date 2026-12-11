import { z } from 'zod';

/**
 * Body of `POST /api/v1/organizations/{organization_id}/invite-links`. The
 * expiry is a date (`2026-12-31`, good through that day in UTC) or an ISO datetime;
 * null or omitted means the link never expires.
 */
export const createInviteLinkSchema = z.object({
	expires_at: z
		.union([z.iso.date(), z.iso.datetime({ offset: true })], { error: 'Invalid expiry date' })
		.nullable()
		.optional()
});

/** Body of `PUT /api/v1/organizations/{organization_id}/slug-invite`. */
export const slugInviteSchema = z.object({
	enabled: z.boolean()
});
