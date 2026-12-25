import { error } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import { resetAuth } from '$lib/auth';
import { POOL, withTransaction } from '$lib/server/services/platform/database.service';
import { storageCredentialsPresent } from '$lib/server/services/platform/storage.service';
import { audit } from '$lib/server/services/platform/audit.service';
import { Cache } from '$lib/server/utils/cache.util';
import {
	externalLinkSchema,
	SETTINGS_BY_KEY,
	SYSTEM_SETTINGS
} from '$lib/shared/registries/system-settings.registry';
import type {
	PublicSettings,
	ObservabilitySettings,
	StoredSetting,
	SystemSettingValue
} from '$lib/shared/types/system-settings.types';
import type { ExternalLink } from '$lib/shared/types/infra.types';
import type { ErrorCode } from '$lib/shared/registries/error-codes.registry';
import { abacSystemResource } from '$lib/server/services/access/abac.service';

const systemSettings = abacSystemResource('system_setting');

/** Settings the app cannot serve without; `npm run setup` saves them. */
const REQUIRED: (keyof PublicSettings)[] = ['base_url', 'application_name'];

const settingsCache = new Cache<Map<string, StoredSetting>>(5000);

/**
 * Forgets the cached settings so the next read goes to the database.
 *
 * @abac-public returns nothing; the next read is only slower
 */
export function clearSettingsCache(): void {
	settingsCache.clear();
}

function loadStoredSettings(): Promise<Map<string, StoredSetting>> {
	return settingsCache.load('all', async () => {
		const result = await POOL.query<{ key: string; value: string; updated_at: Date }>(
			`SELECT key, value, updated_at FROM system_setting`
		);
		return new Map(result.rows.map((row) => [row.key, { value: row.value, updatedAt: row.updated_at }]));
	});
}

function valueOrDefault(stored: Map<string, StoredSetting>, key: string): string {
	return stored.get(key)?.value ?? SETTINGS_BY_KEY.get(key)?.defaultValue ?? '';
}

/**
 * One stored setting, for server code.
 *
 * @abac-public the app reads its own configuration; callers never return it to a user unchecked
 */
export async function getSetting(key: string): Promise<string | undefined> {
	return (await loadStoredSettings()).get(key)?.value;
}

/**
 * Several stored settings, for server code.
 *
 * @abac-public the app reads its own configuration; callers never return it to a user unchecked
 */
export async function getMultipleSettings(keys: string[]): Promise<Record<string, string>> {
	const settings = await loadStoredSettings();
	return Object.fromEntries(
		keys.filter((key) => settings.has(key)).map((key) => [key, settings.get(key)!.value])
	);
}

/**
 * Creates or updates settings inside the caller's transaction. The one place
 * that writes the table. The caller must call clearSettingsCache() after the
 * transaction commits, so a read in between cannot cache the old values.
 */
export async function saveSettings(
	client: PoolClient,
	entries: { key: string; value: string; description: string }[]
): Promise<void> {
	await client.query(
		`INSERT INTO system_setting (key, value, description)
		 SELECT k, v, d FROM unnest($1::text[], $2::text[], $3::text[]) AS t(k, v, d)
		 ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
		[entries.map((entry) => entry.key), entries.map((entry) => entry.value), entries.map((entry) => entry.description)]
	);
}

/** Every registered setting with its value. 403 without a system grant of `system_setting:read`. */
export async function getSystemSettings(userId: string): Promise<SystemSettingValue[]> {
	await systemSettings.require(userId, 'read');

	const stored = await loadStoredSettings();
	return SYSTEM_SETTINGS.map(({ key }) => ({
		key,
		value: valueOrDefault(stored, key),
		updatedAt: stored.get(key)?.updatedAt.toISOString() ?? null
	}));
}

/**
 * Saves already validated settings (see parseSettingsUpdate) and records the
 * change. Keys missing from the table are created with the registry's
 * description. Changing base_url rebuilds the auth instance on this process;
 * other pods pick it up when they restart. 403 without a system grant of
 * `system_setting:update`.
 */
export async function updateSystemSettings(
	userId: string,
	values: Record<string, string>
): Promise<{ saved: string[]; restartRequired: boolean }> {
	await systemSettings.require(userId, 'update');

	const keys = Object.keys(values);
	for (const key of keys) {
		if (!SETTINGS_BY_KEY.has(key)) throw error(400, `Unknown setting: ${key}`);
	}

	// A change made on another pod in the last few seconds must not hide this one.
	clearSettingsCache();
	const stored = await loadStoredSettings();
	const before = Object.fromEntries(keys.map((key) => [key, valueOrDefault(stored, key)]));
	const changed = keys.filter((key) => before[key] !== values[key]);
	if (changed.length === 0) return { saved: [], restartRequired: false };

	await withTransaction(async (client) => {
		await saveSettings(
			client,
			changed.map((key) => ({ key, value: values[key], description: SETTINGS_BY_KEY.get(key)!.help }))
		);

		// Raw HTML is not copied into the log; it can be long and holds script tags.
		await audit(
			userId,
			'settings.update',
			{ type: 'setting' },
			{
				changes: changed.map((key) => ({
					key,
					from: key === 'html.header_content' ? '(html)' : before[key],
					to: key === 'html.header_content' ? '(html)' : values[key]
				}))
			},
			client
		);
	});

	clearSettingsCache();
	if (changed.includes('base_url')) resetAuth();

	return {
		saved: changed,
		restartRequired: changed.some((key) => SETTINGS_BY_KEY.get(key)?.requiresRestart)
	};
}

/**
 * The external tool links for the infra sidebar and quick menu, in order:
 * analytics, tracing, then the custom ones. Empty or malformed values are
 * skipped. Someone who may not read system settings gets none.
 */
export async function getExternalLinks(userId: string): Promise<ExternalLink[]> {
	if (!(await systemSettings.can(userId, 'read'))) return [];

	const stored = await loadStoredSettings();
	const links: ExternalLink[] = [];

	const analytics = valueOrDefault(stored, 'links.analytics_url').trim();
	if (analytics) links.push({ label: 'Analytics', url: analytics });
	const tracing = valueOrDefault(stored, 'links.tracing_url').trim();
	if (tracing) links.push({ label: 'Tracing', url: tracing });

	try {
		const custom = z.array(externalLinkSchema).safeParse(JSON.parse(valueOrDefault(stored, 'links.custom') || '[]'));
		if (custom.success) links.push(...custom.data);
	} catch {
		// A malformed list is shown as no links rather than breaking every page.
	}
	return links;
}

/**
 * Which credentials the environment provides, so the settings page can say
 * what is missing. Values are never returned. 403 without a
 * system grant of `system_setting:read`.
 */
export async function getCredentialStatus(userId: string): Promise<{
	aws: boolean;
	storageAccessKey: boolean;
	storageSecretKey: boolean;
}> {
	await systemSettings.require(userId, 'read');

	const storage = storageCredentialsPresent();
	return {
		aws: Boolean(env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY),
		storageAccessKey: storage.accessKeyId,
		storageSecretKey: storage.secretAccessKey
	};
}

/**
 * App and observability settings from one read of system_setting.
 *
 * @abac-public hooks load these on every request, before anyone is signed in
 */
export async function getAllSettings(): Promise<{ app: PublicSettings; observability: ObservabilitySettings }> {
	let stored: Map<string, StoredSetting>;

	try {
		stored = await loadStoredSettings();
	} catch (e) {
		// 42P01 is a missing table: the database answers but has not been migrated.
		const code = (e as { code?: string }).code === '42P01' ? 'APP_NOT_MIGRATED' : 'DATABASE_UNREACHABLE';
		throw new NotReadyError(code, e);
	}

	for (const key of REQUIRED) {
		if (!stored.get(key)?.value) {
			throw new NotReadyError('APP_NOT_SET_UP', `Required system setting '${key}' has not been configured`);
		}
	}

	const value = (key: string) => valueOrDefault(stored, key).trim();

	return {
		app: {
			base_url: valueOrDefault(stored, 'base_url'),
			application_name: valueOrDefault(stored, 'application_name'),
			header_content: valueOrDefault(stored, 'html.header_content'),
			cat_gifs_enabled: valueOrDefault(stored, 'errors.cat_gifs') === 'true'
		},
		observability: {
			analytics: {
				provider: value('analytics.provider') === 'posthog' ? 'posthog' : 'none',
				posthogHost: value('analytics.posthog.host'),
				posthogToken: value('analytics.posthog.token')
			},
			telemetry: {
				tracesEndpoint: value('telemetry.traces_endpoint'),
				logsEndpoint: value('telemetry.logs_endpoint')
			}
		}
	};
}

/** The app cannot serve yet. The code picks the page shown (see error-codes.ts); the cause is kept for the log. */
export class NotReadyError extends Error {
	constructor(
		public readonly code: ErrorCode,
		cause?: unknown
	) {
		super(`The app is not ready: ${code}`, { cause });
	}
}
