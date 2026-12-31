import { vi } from 'vitest';
import type { AbacHandle, AbacSystemHandle } from '$lib/server/types/abac.types';

/**
 * Stands in for abac.service in every server spec (see vitest.setup.server.ts):
 * each check passes and is recorded, so a service spec can assert which action
 * a function checks. abac.service.spec.ts tests the real check.
 */

type MockHandle = AbacHandle<string> & {
	require: ReturnType<typeof vi.fn>;
	can: ReturnType<typeof vi.fn>;
	grant: ReturnType<typeof vi.fn>;
};

type MockSystemHandle = AbacSystemHandle<string> & {
	require: ReturnType<typeof vi.fn>;
	can: ReturnType<typeof vi.fn>;
	grant: ReturnType<typeof vi.fn>;
};

const handles = new Map<string, MockHandle>();

const systemHandles = new Map<string, MockSystemHandle>();

export const holdsAction = vi.fn(async () => true);
export const grantRoleActions = vi.fn(async () => {});
export const revokeRoleActions = vi.fn(async () => {});

export function abacResource(type: string): MockHandle {
	const handle: MockHandle = {
		type,
		require: vi.fn(async () => {}),
		can: vi.fn(async () => true),
		grant: vi.fn(async () => {})
	};
	handles.set(type, handle);
	return handle;
}

/** Services that declare the same type share one handle, so a spec sees every check. */
export function abacSystemResource(type: string): MockSystemHandle {
	const existing = systemHandles.get(type);
	if (existing) return existing;

	const handle: MockSystemHandle = {
		type,
		require: vi.fn(async () => {}),
		can: vi.fn(async () => true),
		grant: vi.fn(async () => {})
	};
	systemHandles.set(type, handle);
	return handle;
}

/** The system handle a service declared for `type`, to assert its `require` calls. */
export function abacSystemHandle(type: string): MockSystemHandle {
	const handle = systemHandles.get(type);
	if (!handle) throw new Error(`No service declared abacSystemResource('${type}')`);
	return handle;
}

/** The handle a service declared for `type`, to assert its `require` calls. */
export function abacHandle(type: string): MockHandle {
	const handle = handles.get(type);
	if (!handle) throw new Error(`No service declared abacResource('${type}')`);
	return handle;
}
