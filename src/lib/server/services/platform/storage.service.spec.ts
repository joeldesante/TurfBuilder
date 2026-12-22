import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('$env/dynamic/private', () => ({
	env: {
		DATABASE_URL: 'postgresql://test:test@localhost/test',
		SPACES_ACCESS_KEY_ID: 'key',
		SPACES_SECRET_ACCESS_KEY: 'secret'
	}
}));

const { poolQuery } = vi.hoisted(() => ({ poolQuery: vi.fn() }));

// A function expression, not an arrow: the Pool mock is called with `new`.
vi.mock('pg', () => ({
	Pool: vi.fn(function () {
		return {
			query: poolQuery,
			connect: vi.fn(),
			on: vi.fn(),
			end: vi.fn()
		};
	})
}));

const { getSignedUrl } = vi.hoisted(() => ({
	getSignedUrl: vi.fn().mockResolvedValue('https://signed.example/put')
}));

vi.mock('@aws-sdk/s3-request-presigner', () => ({ getSignedUrl }));

const { send } = vi.hoisted(() => ({ send: vi.fn().mockResolvedValue({}) }));

vi.mock('@aws-sdk/client-s3', () => ({
	S3Client: vi.fn(function (config: unknown) {
		return { config, send };
	}),
	PutObjectCommand: vi.fn(function (input: unknown) {
		return { input };
	}),
	GetObjectCommand: vi.fn(function (input: unknown) {
		return { input };
	}),
	DeleteObjectCommand: vi.fn(function (input: unknown) {
		return { input, delete: true };
	})
}));

import { PutObjectCommand, GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import {
	presignPhotoUpload,
	presignContactImportUpload,
	presignContactImportDownload,
	contactImportKey,
	presignPhotoDownload,
	presignDocumentDownload,
	locationPhotoKey,
	listDocumentKey,
	uploadObject,
	keyBelongsToOrg,
	StorageNotConfiguredError,
	isStorageConfigured,
	testStorage
} from './storage.service';
import { clearSettingsCache } from '$lib/server/services/platform/system-settings.service';

const ORG = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
const IMPORT = '3f1c2b9e-0000-4000-8000-000000000001';

function stubSettings(rows: { key: string; value: string }[]) {
	poolQuery.mockResolvedValue({ rows });
}

const configured = [
	{ key: 'spaces.endpoint', value: 'https://nyc3.digitaloceanspaces.com' },
	{ key: 'spaces.region', value: 'nyc3' },
	{ key: 'spaces.bucket', value: 'deice-photos' }
];

beforeEach(() => {
	clearSettingsCache();
	vi.clearAllMocks();
	getSignedUrl.mockResolvedValue('https://signed.example/put');
	stubSettings(configured);
});

describe('locationPhotoKey', () => {
	it('prefixes the key with the org id', () => {
		expect(locationPhotoKey(ORG, 'image/jpeg')).toMatch(new RegExp(`^orgs/${ORG}/locations/`));
	});

	it('uses the extension matching the content type', () => {
		expect(locationPhotoKey(ORG, 'image/jpeg')).toMatch(/\.jpg$/);
		expect(locationPhotoKey(ORG, 'image/webp')).toMatch(/\.webp$/);
		expect(locationPhotoKey(ORG, 'image/png')).toMatch(/\.png$/);
	});

	// Nothing the client sends contributes to the key, so it cannot be guessed.
	it('produces a distinct key each call', () => {
		expect(locationPhotoKey(ORG, 'image/jpeg')).not.toBe(locationPhotoKey(ORG, 'image/jpeg'));
	});
});

describe('listDocumentKey', () => {
	// keyBelongsToOrg guards reads by this prefix, so documents must share it.
	it('places the document under the org and list', () => {
		const key = listDocumentKey(ORG, 'list-1', 'doc-1');

		expect(key).toBe(`orgs/${ORG}/lists/list-1/documents/doc-1.pdf`);
		expect(keyBelongsToOrg(key, ORG)).toBe(true);
	});
});

describe('keyBelongsToOrg', () => {
	it('accepts a key under the org prefix', () => {
		expect(keyBelongsToOrg(`orgs/${ORG}/locations/abc.jpg`, ORG)).toBe(true);
	});

	it('rejects another org key', () => {
		expect(keyBelongsToOrg('orgs/other-org/locations/abc.jpg', ORG)).toBe(false);
	});

	it('rejects a traversal attempt', () => {
		expect(keyBelongsToOrg(`../orgs/${ORG}/locations/abc.jpg`, ORG)).toBe(false);
	});
});

describe('presignPhotoUpload', () => {
	it('returns the signed url and the generated key', async () => {
		const result = await presignPhotoUpload(ORG, 'image/webp', 120_000);

		expect(result.url).toBe('https://signed.example/put');
		expect(result.key).toMatch(new RegExp(`^orgs/${ORG}/locations/`));
	});

	// Pinning both into the signature stops a client presenting a small image
	// for signing and then uploading something else.
	it('binds the content type and length into the signature', async () => {
		await presignPhotoUpload(ORG, 'image/webp', 120_000);

		expect(PutObjectCommand).toHaveBeenCalledWith(
			expect.objectContaining({
				Bucket: 'deice-photos',
				ContentType: 'image/webp',
				ContentLength: 120_000
			})
		);
	});

	it('gives the url a short expiry', async () => {
		await presignPhotoUpload(ORG, 'image/jpeg', 1000);

		expect(getSignedUrl).toHaveBeenCalledWith(
			expect.anything(),
			expect.anything(),
			expect.objectContaining({ expiresIn: 300 })
		);
	});

	it('throws when no bucket is configured', async () => {
		stubSettings([{ key: 'spaces.endpoint', value: 'https://nyc3.digitaloceanspaces.com' }]);

		await expect(presignPhotoUpload(ORG, 'image/jpeg', 1000)).rejects.toThrow(
			StorageNotConfiguredError
		);
	});

	it('throws when no endpoint is configured', async () => {
		stubSettings([{ key: 'spaces.bucket', value: 'deice-photos' }]);

		await expect(presignPhotoUpload(ORG, 'image/jpeg', 1000)).rejects.toThrow(
			StorageNotConfiguredError
		);
	});
});

describe('contactImportKey', () => {
	it('is a csv named for the import, under the org prefix', () => {
		expect(contactImportKey(ORG, IMPORT)).toBe(`orgs/${ORG}/contact-imports/${IMPORT}.csv`);
	});
});

describe('presignContactImportUpload', () => {
	it('returns the signed url and the generated key', async () => {
		const result = await presignContactImportUpload(ORG, IMPORT, 2_000);

		expect(result.url).toBe('https://signed.example/put');
		expect(result.key).toBe(`orgs/${ORG}/contact-imports/${IMPORT}.csv`);
	});

	it('binds the csv type and the length into the signature', async () => {
		await presignContactImportUpload(ORG, IMPORT, 2_000);

		expect(PutObjectCommand).toHaveBeenCalledWith(
			expect.objectContaining({
				Bucket: 'deice-photos',
				ContentType: 'text/csv',
				ContentLength: 2_000
			})
		);
	});

	it('throws when storage is not set up', async () => {
		stubSettings([]);

		await expect(presignContactImportUpload(ORG, IMPORT, 2_000)).rejects.toBeInstanceOf(
			StorageNotConfiguredError
		);
	});
});

describe('presignContactImportDownload', () => {
	it('signs a read of the key', async () => {
		const url = await presignContactImportDownload(`orgs/${ORG}/contact-imports/${IMPORT}.csv`);

		expect(url).toBe('https://signed.example/put');
		expect(GetObjectCommand).toHaveBeenCalledWith({
			Bucket: 'deice-photos',
			Key: `orgs/${ORG}/contact-imports/${IMPORT}.csv`
		});
	});

	it('throws when storage is not set up', async () => {
		stubSettings([]);

		await expect(presignContactImportDownload('k')).rejects.toBeInstanceOf(
			StorageNotConfiguredError
		);
	});
});

describe('presignPhotoDownload', () => {
	it('signs a get for the requested key', async () => {
		getSignedUrl.mockResolvedValue('https://signed.example/get');

		await expect(presignPhotoDownload(`orgs/${ORG}/locations/abc.jpg`)).resolves.toBe(
			'https://signed.example/get'
		);
	});
});

describe('uploadObject', () => {
	it('puts the body at the key with its content type', async () => {
		const body = new Uint8Array([1, 2, 3]);

		await uploadObject(`orgs/${ORG}/lists/l/documents/d.pdf`, body, 'application/pdf');

		expect(PutObjectCommand).toHaveBeenCalledWith({
			Bucket: 'deice-photos',
			Key: `orgs/${ORG}/lists/l/documents/d.pdf`,
			Body: body,
			ContentType: 'application/pdf'
		});
		expect(send).toHaveBeenCalledOnce();
	});

	it('throws when storage is not configured', async () => {
		stubSettings([]);

		await expect(uploadObject('k', new Uint8Array(), 'application/pdf')).rejects.toThrow(
			StorageNotConfiguredError
		);
		expect(send).not.toHaveBeenCalled();
	});
});

describe('presignDocumentDownload', () => {
	it('signs a short-lived get that saves the file under the given name', async () => {
		const key = `orgs/${ORG}/lists/l/documents/d.pdf`;

		await presignDocumentDownload(key, 'Main St.pdf');

		expect(GetObjectCommand).toHaveBeenCalledWith({
			Bucket: 'deice-photos',
			Key: key,
			ResponseContentDisposition: 'attachment; filename="Main St.pdf"'
		});
		expect(getSignedUrl).toHaveBeenCalledWith(
			expect.anything(),
			expect.anything(),
			expect.objectContaining({ expiresIn: 300 })
		);
	});

	it('throws when storage is not configured', async () => {
		stubSettings([]);

		await expect(presignDocumentDownload('k', 'f.pdf')).rejects.toThrow(StorageNotConfiguredError);
	});
});

describe('health checks', () => {
	it('isStorageConfigured needs every setting and the credentials', async () => {
		expect(await isStorageConfigured()).toBe(true);

		clearSettingsCache();
		stubSettings(configured.filter((s) => s.key !== 'spaces.bucket'));
		expect(await isStorageConfigured()).toBe(false);
	});

	it('testStorage writes a probe object and removes it', async () => {
		await testStorage();

		const [put, del] = send.mock.calls.map((c) => c[0]);
		expect(put.input.Key).toMatch(/^health\/probe-/);
		expect(del).toMatchObject({
			delete: true,
			input: { Bucket: 'deice-photos', Key: put.input.Key }
		});
	});

	it('testStorage fails clearly when storage is not set up', async () => {
		stubSettings([]);
		await expect(testStorage()).rejects.toThrow(StorageNotConfiguredError);
	});
});

describe('region', () => {
	// The seeded spaces.region row is an empty string until someone sets it.
	it('falls back to us-east-1 when the setting is empty', async () => {
		stubSettings(configured.map((s) => (s.key === 'spaces.region' ? { ...s, value: '' } : s)));

		await uploadObject('k', new Uint8Array(), 'application/pdf');

		expect(S3Client).toHaveBeenCalledWith(expect.objectContaining({ region: 'us-east-1' }));
	});

	it('uses the configured region when set', async () => {
		await uploadObject('k', new Uint8Array(), 'application/pdf');

		expect(S3Client).toHaveBeenCalledWith(expect.objectContaining({ region: 'nyc3' }));
	});
});
