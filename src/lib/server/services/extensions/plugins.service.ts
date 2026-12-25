// @abac-public-file lists an org's installed plugins for its navigation; no records
import { withOrgTransaction } from '$lib/server/services/platform/database.service';
import { PLUGIN_REGISTRY } from '$plugins/registry';
import type { InstalledPlugin } from '$lib/server/types/plugins.types';

/** The org's enabled plugins that are still in the registry, with their stored config. */
export async function getActivePlugins(orgId: string): Promise<InstalledPlugin[]> {
	// plugin_installation has forced row-level security, so it is read inside
	// the org's transaction; outside one it shows no rows.
	const rows = await withOrgTransaction(orgId, async (client) => {
		const result = await client.query<{ plugin_slug: string; config: Record<string, unknown> }>(
			`SELECT plugin_slug, config FROM plugin_installation WHERE organization_id = $1 AND enabled = true`,
			[orgId]
		);
		return result.rows;
	});

	return rows.flatMap((row) => {
		const manifest = PLUGIN_REGISTRY.get(row.plugin_slug);
		return manifest ? [{ manifest, config: row.config }] : [];
	});
}
