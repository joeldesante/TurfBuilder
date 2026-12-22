import { vi } from 'vitest';

// Every service checks access through abac.service. Server specs get a stand-in
// that allows everything and records each check (src/lib/server/testing/abac.mock.ts).
// abac.service.spec.ts calls vi.unmock to test the real one.
vi.mock('$lib/server/services/access/abac.service', () => import('$lib/server/testing/abac.mock'));
