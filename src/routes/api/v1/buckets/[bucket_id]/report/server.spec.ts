import { beforeEach, describe, expect, it, vi } from 'vitest';

const ID = 'b1b2c3d4-e5f6-7890-abcd-ef1234567890';
const m = vi.hoisted(() => ({ getReport: vi.fn(async () => ({ report: null, canvassers: [] })) }));

vi.mock('$lib/server/services/reporting/report.service', () => m);
vi.mock('$lib/server/services/access/list-access.service', () => ({
	requireUser: (locals: { user?: { id: string } }) => locals.user!.id,
	parseId: (value: string) => value
}));

import { GET } from './+server';

function get(query: string) {
	return GET({
		params: { bucket_id: 'b1' },
		locals: { user: { id: 'u1' } },
		url: new URL(`http://x/report${query}`)
	} as never);
}

beforeEach(() => vi.clearAllMocks());

describe('GET /api/v1/buckets/[bucket_id]/report', () => {
	it('asks the service for a question, with defaults', async () => {
		await get(`?question=${ID}`);
		expect(m.getReport).toHaveBeenCalledWith(
			'u1',
			'b1',
			expect.objectContaining({ subject: { questionId: ID }, interval: 'day' })
		);
	});

	it.each([
		'',
		`?question=${ID}&metric=doors`,
		'?metric=nope',
		'?metric=doors&from=yesterday',
		'?metric=doors&from=2026-02-02&to=2026-01-01'
	])('refuses %s', async (query) => {
		await expect(get(query)).rejects.toMatchObject({ status: 400 });
		expect(m.getReport).not.toHaveBeenCalled();
	});
});
