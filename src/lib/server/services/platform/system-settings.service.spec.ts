import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
	env: { DATABASE_URL: 'postgresql://test:test@localhost/test' } as Record<string, string>,
	pool: { query: vi.fn() },
	audit: vi.fn(),
	resetAuth: vi.fn(),
	storageCredentialsPresent: vi.fn(() => ({ accessKeyId: true, secretAccessKey: false }))
}));
const ADMIN = '11111111-1111-4111-8111-111111111111';

vi.mock('$env/dynamic/private', () => ({ env: mocks.env }));
vi.mock('$lib/server/services/platform/database.service', () => ({
	POOL: mocks.pool,
	withTransaction: async (fn: (c: unknown) => unknown) => fn(mocks.pool)
}));
vi.mock('$lib/server/services/platform/storage.service', () => ({
	storageCredentialsPresent: mocks.storageCredentialsPresent
}));
vi.mock('$lib/auth', () => ({ resetAuth: mocks.resetAuth }));
vi.mock('$lib/server/services/platform/audit.service', () => ({ audit: mocks.audit }));

import {
	getCredentialStatus,
	clearSettingsCache,
	getAllSettings,
	getExternalLinks,
	NotReadyError,
	getSystemSettings,
	updateSystemSettings
} from '$lib/server/services/platform/system-settings.service';
import { abacSystemHandle } from '$lib/server/testing/abac.mock';
import { SYSTEM_SETTINGS } from '$lib/shared/registries/system-settings.registry';

/** Makes the table hold exactly these rows. */
function stored(rows: Record<string, string>) {
	mocks.pool.query.mockImplementation(async (sql: string) => {
		if (sql.startsWith('SELECT')) {
			return {
				rows: Object.entries(rows).map(([key, value]) => ({
					key,
					value,
					updated_at: new Date('2026-10-01T00:00:00Z')
				}))
			};
		}
		return { rows: [], rowCount: 1 };
	});
}

beforeEach(() => {
	clearSettingsCache();
	vi.clearAllMocks();
	stored({});
});

describe('access', () => {
	const denied = { status: 403 };

	it('refuses to show settings or credentials without a system read grant', async () => {
		abacSystemHandle('system_setting').require.mockRejectedValueOnce(denied).mockRejectedValueOnce(denied);

		await expect(getSystemSettings(ADMIN)).rejects.toBe(denied);
		await expect(getCredentialStatus(ADMIN)).rejects.toBe(denied);
		expect(abacSystemHandle('system_setting').require).toHaveBeenCalledWith(ADMIN, 'read');
	});

	it('refuses to save without a system update grant, and touches nothing', async () => {
		abacSystemHandle('system_setting').require.mockRejectedValueOnce(denied);

		await expect(updateSystemSettings(ADMIN, { application_name: 'New' })).rejects.toBe(denied);
		expect(abacSystemHandle('system_setting').require).toHaveBeenCalledWith(ADMIN, 'update');
		expect(mocks.pool.query).not.toHaveBeenCalled();
	});

	it('hides external links from someone who may not read settings', async () => {
		stored({ 'links.analytics_url': 'https://analytics.example.com' });
		abacSystemHandle('system_setting').can.mockResolvedValueOnce(false);

		expect(await getExternalLinks(ADMIN)).toEqual([]);
	});
});

describe('getSystemSettings', () => {
	it('returns every registered setting, falling back to its default', async () => {
		stored({ application_name: 'Acme' });

		const settings = await getSystemSettings(ADMIN);

		expect(settings).toHaveLength(SYSTEM_SETTINGS.length);
		expect(settings.find((s) => s.key === 'application_name')).toMatchObject({
			value: 'Acme',
			updatedAt: '2026-10-01T00:00:00.000Z'
		});
		expect(settings.find((s) => s.key === 'links.custom')).toMatchObject({
			value: '[]',
			updatedAt: null
		});
	});
});

describe('updateSystemSettings', () => {
	it('saves only what changed and records before and after', async () => {
		stored({ application_name: 'Old', 'mail.domain': 'mail.example.com' });

		const result = await updateSystemSettings(ADMIN, {
			application_name: 'New',
			'mail.domain': 'mail.example.com'
		});

		expect(result).toEqual({ saved: ['application_name'], restartRequired: false });
		const write = mocks.pool.query.mock.calls.find((c) => String(c[0]).startsWith('INSERT'))!;
		expect(write[1][0]).toEqual(['application_name']);
		expect(write[1][1]).toEqual(['New']);
		expect(mocks.audit).toHaveBeenCalledWith(
			ADMIN,
			'settings.update',
			{ type: 'setting' },
			{ changes: [{ key: 'application_name', from: 'Old', to: 'New' }] },
			mocks.pool
		);
	});

	it('writes nothing when nothing changed', async () => {
		stored({ application_name: 'Same' });

		expect(await updateSystemSettings(ADMIN, { application_name: 'Same' })).toEqual({
			saved: [],
			restartRequired: false
		});
		expect(mocks.pool.query.mock.calls.some((c) => String(c[0]).startsWith('INSERT'))).toBe(false);
		expect(mocks.audit).not.toHaveBeenCalled();
	});

	it('keeps raw header HTML out of the audit log', async () => {
		await updateSystemSettings(ADMIN, { 'html.header_content': '<script>secret()</script>' });

		expect(JSON.stringify(mocks.audit.mock.calls[0])).not.toContain('secret');
	});

	it('rebuilds auth and asks for a restart when the base URL changes', async () => {
		stored({ base_url: 'http://localhost:5173' });

		const result = await updateSystemSettings(ADMIN, { base_url: 'https://app.example.com' });

		expect(mocks.resetAuth).toHaveBeenCalled();
		expect(result.restartRequired).toBe(true);
	});

	it('answers 400 for an unregistered key and writes nothing', async () => {
		await expect(updateSystemSettings(ADMIN, { nope: 'x' })).rejects.toMatchObject({ status: 400 });
		expect(mocks.pool.query).not.toHaveBeenCalled();
	});
});

describe('getExternalLinks', () => {
	it('lists analytics, tracing, then custom links, skipping empty ones', async () => {
		stored({
			'links.analytics_url': 'https://analytics.example.com',
			'links.tracing_url': '',
			'links.custom': JSON.stringify([{ label: 'Grafana', url: 'https://grafana.example.com' }])
		});

		expect(await getExternalLinks(ADMIN)).toEqual([
			{ label: 'Analytics', url: 'https://analytics.example.com' },
			{ label: 'Grafana', url: 'https://grafana.example.com' }
		]);
	});

	it('treats a malformed custom list as no links', async () => {
		stored({ 'links.analytics_url': '', 'links.custom': '{not json' });

		expect(await getExternalLinks(ADMIN)).toEqual([]);
	});
});

describe('getCredentialStatus', () => {
	it('reports presence only', async () => {
		mocks.env.AWS_ACCESS_KEY_ID = 'AKIA';
		mocks.env.AWS_SECRET_ACCESS_KEY = 'secret';

		const status = await getCredentialStatus(ADMIN);

		expect(status).toEqual({ aws: true, storageAccessKey: true, storageSecretKey: false });
		expect(JSON.stringify(status)).not.toContain('AKIA');
	});

	it('is false for SES when either key is missing', async () => {
		delete mocks.env.AWS_ACCESS_KEY_ID;
		mocks.env.AWS_SECRET_ACCESS_KEY = 'secret';

		expect((await getCredentialStatus(ADMIN)).aws).toBe(false);
	});
});

describe('getAllSettings when the app is not ready', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		clearSettingsCache();
	});

	async function failure(): Promise<NotReadyError> {
		return getAllSettings().then(
			() => {
				throw new Error('expected getAllSettings to fail');
			},
			(e) => e
		);
	}

	it('reports a missing table as not migrated', async () => {
		mocks.pool.query.mockRejectedValue(
			Object.assign(new Error('relation "system_setting" does not exist'), { code: '42P01' })
		);

		const e = await failure();
		expect(e).toBeInstanceOf(NotReadyError);
		expect(e.code).toBe('APP_NOT_MIGRATED');
	});

	it('reports any other database failure as unreachable, keeping the cause', async () => {
		const cause = Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });
		mocks.pool.query.mockRejectedValue(cause);

		const e = await failure();
		expect(e.code).toBe('DATABASE_UNREACHABLE');
		expect(e.cause).toBe(cause);
	});

	it.each([[[]], [[{ key: 'base_url', value: 'https://turf.test', updated_at: new Date() }]]])(
		'reports missing required settings as not set up',
		async (rows) => {
			mocks.pool.query.mockResolvedValue({ rows });

			expect((await failure()).code).toBe('APP_NOT_SET_UP');
		}
	);
});
