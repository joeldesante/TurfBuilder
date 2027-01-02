import { clearSettingsCache, getMultipleSettings, saveSettings } from '$lib/server/services/platform/system-settings.service';
import { error } from '@sveltejs/kit';
import { withTransaction } from '$lib/server/services/platform/database.service';
import { requireActiveMembership } from '$lib/server/services/access/list-access.service';
import { INTEGRATIONS, settingKey } from '$lib/server/utils/integrations.util';
import type { IntegrationDef } from '$lib/server/types/integrations.types';
import { audit } from '$lib/server/services/platform/audit.service';
import { abacSystemResource } from '$lib/server/services/access/abac.service';

const systemSettings = abacSystemResource('system_setting');

/**
 * Data integrations (Google Sheets, VAN and so on). Whether each is on is a system
 * setting (`integration.{id}.enabled`), so it is the same for every
 * organization on the instance: staff can see it, and only someone with
 * a system grant of `system_setting:update` can change it.
 */

/**
 * Every integration with whether it is on. 404 unless the caller is a member.
 *
 * @abac-public the same for every org; any member may see which are on
 */
export async function listIntegrations(
	userId: string,
	orgId: string
): Promise<(IntegrationDef & { enabled: boolean })[]> {
	await requireActiveMembership(userId, orgId);

	const settings = await getMultipleSettings(INTEGRATIONS.map((integration) => settingKey(integration.id)));

	return INTEGRATIONS.map((def) => ({ ...def, enabled: settings[settingKey(def.id)] === 'true' }));
}

/**
 * Turns an integration on or off for the whole instance, and records it in
 * the audit log. 403 without a system grant, 404 for an unknown one.
 */
export async function setIntegrationEnabled(
	userId: string,
	integrationId: string,
	enabled: boolean
): Promise<void> {
	await systemSettings.require(userId, 'update');
	if (!INTEGRATIONS.some((i) => i.id === integrationId)) throw error(404, 'Unknown integration');

	const key = settingKey(integrationId);
	await withTransaction(async (client) => {
		await saveSettings(client, [
			{ key, value: String(enabled), description: `Integration enabled flag: ${integrationId}` }
		]);
		await audit(
			userId,
			'settings.update',
			{ type: 'setting' },
			{ changes: [{ key, to: String(enabled) }] },
			client
		);
	});
	clearSettingsCache();
}
