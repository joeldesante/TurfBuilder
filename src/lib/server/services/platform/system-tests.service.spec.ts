import { describe, it, expect, vi, beforeEach } from 'vitest';
const mocks = vi.hoisted(() => ({
	pool: { query: vi.fn() },
	audit: vi.fn(),
	deliverEmail: vi.fn(),
	isMailConfigured: vi.fn(),
	testStorage: vi.fn()
}));

const ADMIN = '11111111-1111-4111-8111-111111111111';

vi.mock('$env/dynamic/private', () => ({
	env: { DATABASE_URL: 'postgresql://test:test@localhost/test' }
}));

vi.mock('$lib/server/services/platform/database.service', () => ({ POOL: mocks.pool }));
vi.mock('$lib/server/services/platform/mail.service', () => ({
	deliverEmail: mocks.deliverEmail,
	isMailConfigured: mocks.isMailConfigured
}));
vi.mock('$lib/server/services/platform/storage.service', () => ({
	testStorage: mocks.testStorage,
	StorageNotConfiguredError: class StorageNotConfiguredError extends Error {
		constructor() {
			super('Storage is not set up.');
		}
	}
}));
vi.mock('$lib/server/services/platform/audit.service', () => ({ audit: mocks.audit }));

import {
	sendTestMail,
	testStorageConnection
} from '$lib/server/services/platform/system-tests.service';
import { StorageNotConfiguredError } from '$lib/server/services/platform/storage.service';

beforeEach(() => {
	vi.clearAllMocks();
	mocks.isMailConfigured.mockResolvedValue(true);
	mocks.pool.query.mockResolvedValue({ rows: [{ email: 'grace@example.com' }] });
});

describe('sendTestMail', () => {
	it('sends to the admin and audits it', async () => {
		expect(await sendTestMail(ADMIN)).toEqual({ to: 'grace@example.com' });
		expect(mocks.deliverEmail).toHaveBeenCalledWith(
			'grace@example.com',
			'system.test',
			'Test email',
			expect.any(String)
		);
		expect(mocks.audit).toHaveBeenCalledWith(
			ADMIN,
			'mail.test',
			{ type: 'system' },
			{ to: 'grace@example.com' }
		);
	});

	it('answers 409 when mail is not set up', async () => {
		mocks.isMailConfigured.mockResolvedValue(false);

		await expect(sendTestMail(ADMIN)).rejects.toMatchObject({ status: 409 });
	});

	it('answers 502 and hides the transport error', async () => {
		mocks.deliverEmail.mockRejectedValue(new Error('smtp password rejected'));
		const failure = await sendTestMail(ADMIN).catch((e) => e);

		expect(failure.status).toBe(502);
		expect(JSON.stringify(failure.body)).not.toContain('password');
	});
});

describe('testStorageConnection', () => {
	it('audits a good probe', async () => {
		await testStorageConnection(ADMIN);

		expect(mocks.audit).toHaveBeenCalledWith(ADMIN, 'storage.test', { type: 'system' });
	});

	it('answers 409 when storage is not set up', async () => {
		mocks.testStorage.mockRejectedValue(new StorageNotConfiguredError());

		await expect(testStorageConnection(ADMIN)).rejects.toMatchObject({ status: 409 });
	});

	it('answers 502 without leaking the S3 error', async () => {
		mocks.testStorage.mockRejectedValue(new Error('AccessDenied for key AKIA123'));
		const failure = await testStorageConnection(ADMIN).catch((e) => e);

		expect(failure.status).toBe(502);
		expect(JSON.stringify(failure.body)).not.toContain('AKIA');
		expect(mocks.audit).not.toHaveBeenCalled();
	});
});
