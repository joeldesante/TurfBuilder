/**
 * Object storage for location photos and generated documents, backed by
 * DigitalOcean Spaces.
 *
 * Endpoint, region, and bucket are runtime settings so an instance can be
 * pointed at a different bucket without a redeploy; credentials come from the
 * environment and are never stored in the database. This mirrors how
 * $lib/server/services/platform/mail.ts splits its configuration.
 *
 * Photo uploads never pass through this server: the browser is handed a presigned
 * PUT and writes straight to the bucket, which keeps multi-megabyte phone
 * photos off the app server and survives flaky field connections better.
 */

export interface SpacesSettings {
	endpoint: string;
	region: string;
	bucket: string;
}
