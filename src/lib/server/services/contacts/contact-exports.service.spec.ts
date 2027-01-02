import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => {
	class FunctionsNotConfiguredError extends Error {}
	return {
		query: vi.fn(),
		invokeFunction: vi.fn(),
		isStorageConfigured: vi.fn(),
		presignContactExportDownload: vi.fn(),
		FunctionsNotConfiguredError
	};
});

const ORG = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
const ID = '11111111-1111-4111-8111-111111111111';
const selection = { all: false as const, ids: [ID] };
const job = { id: 'e1', status: 'queued', row_count: 1, error: null };

vi.mock('$lib/server/services/platform/database.service', () => ({
	withOrgTransaction: (_orgId: string, run: (client: unknown) => unknown) =>
		run({ query: mocks.query })
}));
vi.mock('$lib/server/services/access/list-access.service', () => ({
	requireActiveMembership: vi.fn(),
	requireContactExportOrg: vi.fn(async () => 'a1b2c3d4-e5f6-7890-abcd-ef1234567890')
}));
vi.mock('$lib/server/services/extensions/functions.service', () => ({
	invokeFunction: mocks.invokeFunction,
	FunctionsNotConfiguredError: mocks.FunctionsNotConfiguredError
}));
vi.mock('$lib/server/services/platform/storage.service', () => ({
	isStorageConfigured: mocks.isStorageConfigured,
	presignContactExportDownload: mocks.presignContactExportDownload
}));
vi.mock('$lib/server/utils/logger.util', () => ({ logger: { error: vi.fn() } }));

import { getContactExport, startContactExport } from './contact-exports.service';
import { abacHandle } from '$lib/server/testing/abac.mock';

beforeEach(() => {
	vi.resetAllMocks();
	mocks.isStorageConfigured.mockResolvedValue(true);
	mocks.query.mockResolvedValue({ rows: [job] });
});

describe('startContactExport', () => {
	it('records the selection, then starts the function', async () => {
		await expect(startContactExport('u1', ORG, selection)).resolves.toEqual({ ...job, url: null });

		expect(abacHandle('contact').require).toHaveBeenCalledWith('u1', ORG, null, 'read');
		expect(mocks.query.mock.calls[0][0]).toContain('INSERT INTO universe.contact_export_job');
		expect(mocks.invokeFunction).toHaveBeenCalledWith('export-contacts', {
			orgId: ORG,
			exportId: 'e1'
		});
	});

	it('answers 503 and records nothing when storage is not set up', async () => {
		mocks.isStorageConfigured.mockResolvedValue(false);

		await expect(startContactExport('u1', ORG, selection)).rejects.toMatchObject({ status: 503 });
		expect(mocks.query).not.toHaveBeenCalled();
	});

	it('marks the export failed when the function cannot be started', async () => {
		mocks.invokeFunction.mockRejectedValue(new Error('down'));

		await expect(startContactExport('u1', ORG, selection)).rejects.toMatchObject({ status: 503 });
		expect(mocks.query.mock.calls[1][0]).toContain("status = 'failed'");
	});
});

describe('getContactExport', () => {
	it('gives a download link only once completed', async () => {
		const created_at = new Date('2026-12-31T12:00:00Z');
		mocks.presignContactExportDownload.mockResolvedValue('https://signed.example');
		mocks.query
			.mockResolvedValueOnce({ rows: [{ ...job, storage_key: null, created_at }] })
			.mockResolvedValueOnce({
				rows: [{ ...job, status: 'completed', storage_key: 'k', created_at }]
			});

		await expect(getContactExport('u1', 'e1')).resolves.toMatchObject({ url: null });
		await expect(getContactExport('u1', 'e1')).resolves.toMatchObject({
			url: 'https://signed.example'
		});
		expect(mocks.presignContactExportDownload).toHaveBeenCalledWith('k', 'contacts-2026-12-31.csv');
	});
});
