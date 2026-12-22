import { vi } from 'vitest';
import type { AbacHandle } from '$lib/server/types/abac.types';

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

const handles = new Map<string, MockHandle>();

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

/** The handle a service declared for `type`, to assert its `require` calls. */
export function abacHandle(type: string): MockHandle {
	const handle = handles.get(type);
	if (!handle) throw new Error(`No service declared abacResource('${type}')`);
	return handle;
}
