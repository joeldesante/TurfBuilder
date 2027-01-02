import { describe, it, expect, vi, beforeEach } from 'vitest';
const { mockClient } = vi.hoisted(() => ({
	mockClient: { query: vi.fn(), release: vi.fn() }
}));

const ORG = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';

const BUCKET = 'b1b2c3d4-e5f6-7890-abcd-ef1234567890';

const stored: BucketFilters = {
	v: 2,
	people: null,
	locations: { operator: 'AND', filters: [{ item: 'city', operation: 'equals', value: 'Austin' }] }
};

const found = { rowCount: 1, rows: [{ id: BUCKET, filters: stored }] };

/** Saved filters that no longer pass the schema. */
const invalidFilters = { v: 2, people: 'nope', locations: null };

const input = { name: 'Voters', slug: 'voters', filters: stored };

const off = { enabled: false, matchType: 'ONE_OR_MORE' as const, conditions: [] };

const legacyAustin = convertBucketFilter({
	people: off,
	locations: {
		enabled: true,
		matchType: 'ALL',
		conditions: [{ filterId: 'city', qualifierId: 'is', value: 'Austin' }]
	}
});

const legacyBroken = convertBucketFilter({
	people: off,
	locations: {
		enabled: true,
		matchType: 'ALL',
		conditions: [{ filterId: 'city', qualifierId: 'contains', value: '50%' }]
	}
});

vi.mock('$env/dynamic/private', () => ({
	env: { DATABASE_URL: 'postgresql://test:test@localhost/test' }
}));

// A function expression, not an arrow: the Pool mock is called with `new`.
vi.mock('pg', () => ({
	Pool: vi.fn(function () {
		return {
			query: mockClient.query,
			connect: vi.fn().mockResolvedValue(mockClient),
			on: vi.fn(),
			end: vi.fn()
		};
	})
}));

import type { BucketFilters } from '$lib/shared/types/filters.types';
import { convertBucketFilter } from '$lib/server/services/lists/filter-converter.service';
import {
	listBuckets,
	createBucket,
	getBucket,
	replaceBucket,
	updateBucket,
	deleteBucket,
	listBucketLocations,
	getBucketMapOverview,
	getBucketMapViewport,
	clusterCellDegrees,
	MAX_MAP_POINTS,
	listBucketPeople,
	bucketSections,
	convertAllBucketFilters,
	findBucketBySlug,
	findBucketForPage,
	getBucketPage,
	countBucketLocations,
	getBucketNavigation,
	listBucketNavigation,
	queryBucketEntitiesPage,
	resolveBucketFilters,
	InvalidBucketFiltersError,
	UnconvertibleBucketError
} from '$lib/server/services/contacts/buckets.service';
import { abacHandle, setGrantActions } from '$lib/server/testing/abac.mock';

/** Answers membership, the bucket-in-org lookup, and everything else with `rest`. */
function stub(rest: (sql: string, values?: unknown[]) => unknown = () => found, member = true) {
	mockClient.query.mockImplementation((sql: string, values?: unknown[]) => {
		if (sql.includes('FROM auth.member')) {
			return Promise.resolve(
				member ? { rowCount: 1, rows: [{ organization_id: ORG }] } : { rowCount: 0, rows: [] }
			);
		}
		if (sql.includes('SELECT 1 FROM universe.bucket')) return Promise.resolve(found);
		return Promise.resolve(rest(sql, values));
	});
}

function sqlRun(fragment: string) {
	return mockClient.query.mock.calls.find((c) => String(c[0]).includes(fragment));
}

beforeEach(() => {
	vi.clearAllMocks();
	stub();
});

describe('access', () => {
	it.each([
		['getBucket', () => getBucket('u1', BUCKET), BUCKET, 'read'],
		['updateBucket', () => updateBucket('u1', BUCKET, { name: 'A' }), BUCKET, 'update'],
		[
			'replaceBucket',
			() => replaceBucket('u1', BUCKET, { name: 'A', slug: 'a', filters: stored }),
			BUCKET,
			'update'
		],
		['deleteBucket', () => deleteBucket('u1', BUCKET), BUCKET, 'delete'],
		['countBucketLocations', () => countBucketLocations('u1', BUCKET), BUCKET, 'read'],
		['listBucketLocations', () => listBucketLocations('u1', BUCKET, 1), BUCKET, 'read'],
		['listBucketPeople', () => listBucketPeople('u1', BUCKET, 1), BUCKET, 'read'],
		['getBucketMapOverview', () => getBucketMapOverview('u1', BUCKET), BUCKET, 'read'],
		[
			'createBucket',
			() => createBucket('u1', ORG, { name: 'A', slug: 'a', filters: stored }),
			null,
			'create'
		]
	])('%s checks bucket %s %s', async (_name, run, resourceId, verb) => {
		await run().catch(() => {});

		expect(abacHandle('bucket').require).toHaveBeenCalledWith('u1', ORG, resourceId, verb);
	});

	it('createBucket gives its creator every permission inside the new bucket', async () => {
		await createBucket('u1', ORG, { name: 'A', slug: 'a', filters: stored });

		const creator = { type: 'user', id: 'u1' };
		for (const [type, verbs] of [
			['bucket', ['read', 'update', 'delete']],
			['list', ['create', 'read', 'update', 'delete', 'print']],
			['turf', ['create', 'read', 'update', 'delete']],
			['survey', ['create', 'read', 'update', 'delete']],
			['script', ['create', 'read', 'update', 'delete']]
		]) {
			expect(setGrantActions).toHaveBeenCalledWith(
				expect.anything(),
				ORG,
				creator,
				BUCKET,
				type,
				verbs,
				'allow'
			);
		}
	});

	it.each([
		['listBuckets', () => listBuckets('u1', ORG)],
		['getBucketNavigation', () => getBucketNavigation('u1', ORG)]
	])('%s leaves out buckets the caller may not read', async (_name, run) => {
		abacHandle('bucket').can.mockResolvedValueOnce(false);

		expect(await run()).toEqual([]);
		expect(abacHandle('bucket').can).toHaveBeenCalledWith('u1', ORG, BUCKET, 'read');
	});
});

describe('listBuckets', () => {
	it("selects only the org's buckets", async () => {
		await listBuckets('u1', ORG);

		expect(sqlRun('WHERE org_id = $1 AND deleted_at IS NULL')![1]).toEqual([ORG]);
	});

	it('returns 404 for a non-member and queries nothing', async () => {
		stub(() => found, false);

		await expect(listBuckets('u1', ORG)).rejects.toMatchObject({ status: 404 });
		expect(sqlRun('FROM universe.bucket WHERE org_id')).toBeUndefined();
	});
});

describe('createBucket', () => {
	it('inserts into the org with the filters as JSON', async () => {
		await createBucket('u1', ORG, input);

		expect(sqlRun('INSERT INTO universe.bucket')![1]).toEqual([
			'Voters',
			'voters',
			ORG,
			JSON.stringify(input.filters)
		]);
	});

	it('returns 409 when the slug is taken', async () => {
		stub((sql) => {
			if (sql.includes('INSERT INTO universe.bucket'))
				throw Object.assign(new Error(), { code: '23505' });
			return found;
		});

		await expect(createBucket('u1', ORG, input)).rejects.toMatchObject({ status: 409 });
	});
});

describe('getBucket', () => {
	it('scopes the select to the bucket and org', async () => {
		await getBucket('u1', BUCKET);

		expect(sqlRun('WHERE id = $1 AND org_id = $2')![1]).toEqual([BUCKET, ORG]);
	});

	it('returns 404 when no org of the caller has it', async () => {
		stub(() => found, false);

		await expect(getBucket('u1', BUCKET)).rejects.toMatchObject({ status: 404 });
	});

	it('returns null filters, rather than failing, when the saved filters are no longer valid', async () => {
		stub(() => ({ rowCount: 1, rows: [{ id: BUCKET, filter: null, filters: invalidFilters }] }));

		expect(await getBucket('u1', BUCKET)).toMatchObject({ id: BUCKET, filters: null });
	});
});

describe('deleteBucket', () => {
	it('marks the bucket deleted instead of removing it', async () => {
		await deleteBucket('u1', BUCKET);

		const [sql, values] = sqlRun('UPDATE universe.bucket SET deleted_at')!;
		expect(sql).toContain('deleted_at IS NULL');
		expect(values).toEqual([BUCKET, ORG]);
		expect(sqlRun('DELETE FROM universe.bucket')).toBeUndefined();
	});

	it('returns 404 when the bucket is already deleted', async () => {
		stub((sql) => (sql.includes('SET deleted_at') ? { rowCount: 0, rows: [] } : found));

		await expect(deleteBucket('u1', BUCKET)).rejects.toMatchObject({ status: 404 });
	});

	it('returns 404 when no org of the caller has it', async () => {
		stub(() => found, false);

		await expect(deleteBucket('u1', BUCKET)).rejects.toMatchObject({ status: 404 });
		expect(sqlRun('SET deleted_at')).toBeUndefined();
	});
});

describe('deleted buckets are left out', () => {
	it.each([
		['listBuckets', () => listBuckets('u1', ORG)],
		['getBucket', () => getBucket('u1', BUCKET)],
		['updateBucket', () => updateBucket('u1', BUCKET, { name: 'x' })],
		['listBucketNavigation', () => getBucketNavigation('u1', ORG)],
		['finding by slug', () => getBucketPage('u1', ORG, 'voters')]
	])('%s only reads live buckets', async (_name, run) => {
		await run().catch(() => {});

		const reads = mockClient.query.mock.calls
			.map((c) => String(c[0]))
			.filter((sql) => /FROM universe\.bucket|UPDATE universe\.bucket/.test(sql))
			.filter((sql) => !sql.includes('SELECT 1 FROM universe.bucket'));
		expect(reads.length).toBeGreaterThan(0);
		for (const sql of reads) expect(sql).toContain('deleted_at IS NULL');
	});
});

describe('replaceBucket and updateBucket', () => {
	it('replace sends all three fields', async () => {
		await replaceBucket('u1', BUCKET, input);

		expect(sqlRun('UPDATE universe.bucket')![1]).toEqual([
			BUCKET,
			ORG,
			'Voters',
			'voters',
			JSON.stringify(input.filters)
		]);
	});

	it('update sends null for the fields left out so they keep their value', async () => {
		await updateBucket('u1', BUCKET, { name: 'New' });

		expect(sqlRun('UPDATE universe.bucket')![1]).toEqual([BUCKET, ORG, 'New', null, null]);
	});

	it('returns 409 when the slug is taken', async () => {
		stub((sql) => {
			if (sql.includes('UPDATE universe.bucket'))
				throw Object.assign(new Error(), { code: '23505' });
			return found;
		});

		await expect(updateBucket('u1', BUCKET, { slug: 'x' })).rejects.toMatchObject({
			status: 409
		});
	});
});

describe('buckets made before the filter editor', () => {
	const row = (filter: unknown, filters: unknown = null) => ({
		rowCount: 1,
		rows: [
			{ id: BUCKET, org_id: ORG, name: 'Old', slug: 'old', filter, filters, created_at: 'then' }
		]
	});

	function stubRow(filter: unknown, filters: unknown = null) {
		stub((sql) =>
			sql.startsWith('SELECT id, org_id')
				? row(filter, filters)
				: sql.includes('UPDATE universe.bucket SET filters')
					? { rowCount: 1, rows: [] }
					: found
		);
	}

	it('converts the old filter when the bucket is read, and saves the result', async () => {
		stubRow(legacyAustin);

		const bucket = await getBucket('u1', BUCKET);

		expect(bucket.filters?.locations?.filters).toEqual([
			{ item: 'city', operation: 'equals', value: 'Austin', caseSensitive: true }
		]);
		expect(String(sqlRun('UPDATE universe.bucket SET filters')![0])).toContain('filters IS NULL');
	});

	it('does not return the old filter column', async () => {
		stubRow(legacyAustin);

		expect(await getBucket('u1', BUCKET)).not.toHaveProperty('filter');
	});

	it('leaves the old filter alone', async () => {
		stubRow(legacyAustin);

		await getBucket('u1', BUCKET);

		expect(String(sqlRun('UPDATE universe.bucket SET filters')![0])).not.toMatch(/SET filter\b/);
	});

	it('returns null filters, rather than failing, for one that cannot be converted', async () => {
		stubRow(legacyBroken);

		expect(await getBucket('u1', BUCKET)).toMatchObject({ id: BUCKET, filters: null });
		expect(sqlRun('UPDATE universe.bucket SET filters')).toBeUndefined();
	});

	it('does not convert a bucket that already has filters', async () => {
		stubRow(legacyAustin, stored);

		expect((await getBucket('u1', BUCKET)).filters).toEqual(stored);
		expect(sqlRun('UPDATE universe.bucket SET filters')).toBeUndefined();
	});

	it('converts each bucket in a listing, and a broken one does not hide the rest', async () => {
		stub((sql) =>
			sql.startsWith('SELECT id, org_id')
				? {
						rowCount: 2,
						rows: [
							{ id: 'a', filter: legacyBroken, filters: null },
							{ id: 'b', filter: legacyAustin, filters: null }
						]
					}
				: { rowCount: 1, rows: [] }
		);

		const buckets = await listBuckets('u1', ORG);

		expect(buckets.map((b) => b.filters === null)).toEqual([true, false]);
	});
});

describe('listBucketLocations and listBucketPeople', () => {
	function stubFilter(total: number, filters: unknown = stored, filter: unknown = null) {
		stub((sql) => {
			if (sql.startsWith('SELECT id, org_id')) {
				return { rowCount: 1, rows: [{ id: BUCKET, filter, filters }] };
			}
			if (sql.includes('MATERIALIZED'))
				return { rowCount: 1, rows: [{ id: 'l1', total_count: String(total) }] };
			if (sql.includes('COUNT(*)')) return { rows: [{ count: String(total) }] };
			return { rowCount: 1, rows: [{ id: 'l1' }] };
		});
	}

	it("returns a page of the bucket's matches with the total", async () => {
		stubFilter(250);

		expect(await listBucketLocations('u1', BUCKET, 2)).toEqual({
			items: [{ id: 'l1' }],
			totalCount: 250,
			page: 2,
			pageSize: 100
		});
	});

	it("compiles the bucket's filters, with the columns the page shows", async () => {
		stubFilter(1);

		await listBucketLocations('u1', BUCKET, 1);

		const count = sqlRun('COUNT(*)')!;
		expect(String(count[0])).toContain('SELECT vl.id, vl.name, vl.address_line_1');
		expect(String(count[0])).toContain('lower(vl.city) = lower($1)');
		expect(count[1]).toEqual(['Austin', 100, 0]);
	});

	it("reads the bucket's filters within its org", async () => {
		stubFilter(1);

		await listBucketLocations('u1', BUCKET, 1);

		expect(sqlRun('SELECT id, org_id')![1]).toEqual([BUCKET, ORG]);
	});

	it('orders locations by name with an id tiebreak', async () => {
		stubFilter(1);

		await listBucketLocations('u1', BUCKET, 1);

		expect(sqlRun('LIMIT $2 OFFSET $3')![0]).toContain(
			'ORDER BY name NULLS LAST, address_line_1 NULLS LAST, id'
		);
	});

	it('returns an empty page when the bucket does not include that entity', async () => {
		stubFilter(1);

		expect(await listBucketPeople('u1', BUCKET, 4)).toEqual({
			items: [],
			totalCount: 0,
			page: 1,
			pageSize: 100
		});
		expect(sqlRun('COUNT(*)')).toBeUndefined();
	});

	it('uses the converted old filter for a bucket that has not been converted', async () => {
		stubFilter(1, null, legacyAustin);

		await listBucketLocations('u1', BUCKET, 1);

		expect(sqlRun('COUNT(*)')![1]).toEqual(['Austin', 100, 0]);
	});

	it('answers 422 for a bucket whose old filter cannot be converted', async () => {
		stubFilter(1, null, legacyBroken);

		await expect(listBucketLocations('u1', BUCKET, 1)).rejects.toMatchObject({ status: 422 });
		expect(sqlRun('COUNT(*)')).toBeUndefined();
	});

	it("answers 404 when the bucket is in none of the caller's orgs", async () => {
		stub(undefined, false);

		await expect(listBucketLocations('u1', BUCKET, 1)).rejects.toMatchObject({ status: 404 });
	});
});

describe('the bucket map', () => {
	const point = (id: string) => ({
		id,
		name: null,
		address_line_1: null,
		city: null,
		latitude: 30,
		longitude: -97
	});
	const viewport = { west: -98, south: 29, east: -96, north: 31, zoom: 10 };

	/** Answers the bucket lookup, then `rest` for every other query. */
	function stubMap(rest: (sql: string) => unknown, filters: unknown = stored) {
		stub((sql) => {
			if (sql.startsWith('SELECT id, org_id')) {
				return { rowCount: 1, rows: [{ id: BUCKET, filter: null, filters }] };
			}
			return rest(sql);
		});
	}

	it('sizes a bubble cell to about 60 pixels at the zoom', () => {
		expect(clusterCellDegrees(0)).toBeCloseTo((360 / 512) * 60);
		expect(clusterCellDegrees(1)).toBeCloseTo(clusterCellDegrees(0) / 2);
	});

	it("opens on the count and box of the bucket's located matches", async () => {
		stubMap(() => ({ rows: [{ total: 3, west: -98, south: 29, east: -96, north: 31 }] }));

		expect(await getBucketMapOverview('u1', BUCKET)).toEqual({
			total: 3,
			bounds: { west: -98, south: 29, east: -96, north: 31 }
		});
		const [sql, params] = sqlRun('ST_Extent')!;
		expect(String(sql)).toContain('lower(vl.city) = lower($1)');
		expect(String(sql)).toContain('coordinates IS NOT NULL');
		expect(params).toEqual(['Austin']);
	});

	it('opens with no box when nothing has a position', async () => {
		stubMap(() => ({ rows: [{ total: 0, west: null, south: null, east: null, north: null }] }));

		expect(await getBucketMapOverview('u1', BUCKET)).toEqual({ total: 0, bounds: null });
	});

	it('sends a viewport with few enough locations as single points, within the box', async () => {
		stubMap(() => ({ rows: [point('l1')] }));

		expect(await getBucketMapViewport('u1', BUCKET, viewport)).toEqual({
			points: [point('l1')],
			clusters: []
		});
		const [sql, params] = sqlRun('ST_MakeEnvelope')!;
		expect(String(sql)).toContain(`LIMIT ${MAX_MAP_POINTS + 1}`);
		expect(params).toEqual(['Austin', -98, 29, -96, 31]);
		expect(sqlRun('GROUP BY')).toBeUndefined();
	});

	it('merges a fuller viewport into bubbles, keeping a lone location as a point', async () => {
		stubMap((sql) =>
			sql.includes('GROUP BY')
				? {
						rows: [
							{
								cell_x: 1,
								cell_y: 2,
								count: 40,
								latitude: 30,
								longitude: -97,
								id: 'l1',
								name: null,
								address_line_1: null,
								city: null
							},
							{
								cell_x: 3,
								cell_y: 4,
								count: 1,
								latitude: 30.5,
								longitude: -96.5,
								id: 'l9',
								name: 'Deli',
								address_line_1: '1 Main',
								city: 'Austin'
							}
						]
					}
				: { rows: Array.from({ length: MAX_MAP_POINTS + 1 }, (_, i) => point(`l${i}`)) }
		);

		const result = await getBucketMapViewport('u1', BUCKET, viewport);

		expect(result.clusters).toEqual([{ id: '10:1:2', latitude: 30, longitude: -97, count: 40 }]);
		expect(result.points).toEqual([
			{
				id: 'l9',
				name: 'Deli',
				address_line_1: '1 Main',
				city: 'Austin',
				latitude: 30.5,
				longitude: -96.5
			}
		]);
		expect(sqlRun('GROUP BY')![1]).toEqual(['Austin', -98, 29, -96, 31, clusterCellDegrees(10)]);
	});

	it('reads a viewport across the antimeridian as two boxes', async () => {
		stubMap(() => ({ rows: [] }));

		await getBucketMapViewport('u1', BUCKET, { ...viewport, west: 170, east: -170 });

		expect(sqlRun('ST_MakeEnvelope')![1]).toEqual(['Austin', 170, 29, 180, 31, -180, 29, -170, 31]);
	});

	it('draws nothing when the bucket does not include locations', async () => {
		stubMap(() => ({ rows: [] }), { ...stored, locations: null });

		expect(await getBucketMapViewport('u1', BUCKET, viewport)).toEqual({
			points: [],
			clusters: []
		});
		expect(sqlRun('ST_MakeEnvelope')).toBeUndefined();
	});
});

describe('resolveBucketFilters', () => {
	const row = (change = {}) => ({ id: BUCKET, filter: legacyAustin, filters: null, ...change });
	const resolve = (r = row()) => resolveBucketFilters(mockClient as never, ORG, r);

	beforeEach(() => {
		mockClient.query.mockResolvedValue({ rowCount: 1, rows: [] });
	});

	it('returns the stored filters without touching the database or the old filter', async () => {
		expect(await resolve(row({ filter: 'not even json', filters: stored }))).toEqual(stored);
		expect(mockClient.query).not.toHaveBeenCalled();
	});

	it('refuses stored filters that are not valid, instead of using them', async () => {
		await expect(resolve(row({ filters: invalidFilters }))).rejects.toThrow(
			InvalidBucketFiltersError
		);
		await expect(resolve(row({ filters: invalidFilters }))).rejects.toThrow(/no longer valid/);
	});

	it('refuses them as an unconvertible bucket, so callers that skip those skip it too', async () => {
		await expect(resolve(row({ filters: invalidFilters }))).rejects.toThrow(
			UnconvertibleBucketError
		);
	});

	it('converts the old filter when there are none, and saves the result', async () => {
		const result = await resolve();

		expect(result.locations?.filters).toEqual([
			{ item: 'city', operation: 'equals', value: 'Austin', caseSensitive: true }
		]);
		expect(result.people).toBeNull();
		expect(sqlRun('UPDATE universe.bucket')![1]).toEqual([BUCKET, ORG, JSON.stringify(result)]);
	});

	it('saves only if nothing has been saved, so concurrent requests cannot overwrite each other', async () => {
		await resolve();

		expect(String(sqlRun('UPDATE universe.bucket')![0])).toContain('filters IS NULL');
		expect(String(sqlRun('UPDATE universe.bucket')![0])).toContain('org_id = $2');
	});

	it("uses another request's filters if it saved first", async () => {
		mockClient.query.mockImplementation(async (text: string) =>
			text.includes('UPDATE')
				? { rowCount: 0, rows: [] }
				: { rowCount: 1, rows: [{ filters: stored }] }
		);

		expect(await resolve()).toEqual(stored);
	});

	it('treats a bucket with no old filter either as including nothing', async () => {
		expect(await resolve(row({ filter: null }))).toEqual({ v: 2, people: null, locations: null });
	});

	it('throws, and saves nothing, when the old filter cannot be converted', async () => {
		const attempt = resolve(row({ filter: legacyBroken }));

		await expect(attempt).rejects.toBeInstanceOf(UnconvertibleBucketError);
		await expect(attempt).rejects.toMatchObject({
			bucketId: BUCKET,
			reason: expect.stringContaining('locations:')
		});
		expect(sqlRun('UPDATE universe.bucket')).toBeUndefined();
	});
});

describe('bucketSections', () => {
	it('reports which kinds of record a bucket includes', () => {
		expect(bucketSections(stored)).toEqual({
			people: { enabled: false },
			locations: { enabled: true }
		});
		expect(
			bucketSections({ v: 2, people: { operator: 'AND', filters: [] }, locations: null })
		).toEqual({
			people: { enabled: true },
			locations: { enabled: false }
		});
	});
});

describe('convertAllBucketFilters', () => {
	function answer(orgs: string[], buckets: Record<string, unknown[]>) {
		mockClient.query.mockImplementation(async (text: string, values?: unknown[]) => {
			if (text.includes('FROM auth.organization')) return { rows: orgs.map((id) => ({ id })) };
			if (text.includes('SELECT id, slug, filter, filters')) {
				return { rows: buckets[String((values as string[])[0])] ?? [] };
			}
			return { rowCount: 1, rows: [] };
		});
	}

	it('converts each bucket that has not been and counts the ones that have', async () => {
		answer([ORG], {
			[ORG]: [
				{ id: 'a', slug: 'a', filter: legacyAustin, filters: null },
				{ id: 'b', slug: 'b', filter: legacyAustin, filters: stored }
			]
		});

		expect(await convertAllBucketFilters()).toEqual({ converted: 1, alreadyDone: 1, failed: [] });
	});

	it('reports the buckets it could not convert and carries on with the rest', async () => {
		answer([ORG], {
			[ORG]: [
				{ id: 'bad', slug: 'bad-bucket', filter: legacyBroken, filters: null },
				{ id: 'good', slug: 'good', filter: legacyAustin, filters: null }
			]
		});

		const report = await convertAllBucketFilters();

		expect(report.converted).toBe(1);
		expect(report.failed).toEqual([
			{
				orgId: ORG,
				bucketId: 'bad',
				slug: 'bad-bucket',
				reason: expect.stringContaining('locations:')
			}
		]);
	});

	it('works through every organization, each in its own transaction', async () => {
		const other = 'c1b2c3d4-e5f6-7890-abcd-ef1234567890';
		answer([ORG, other], {
			[ORG]: [{ id: 'a', slug: 'a', filter: legacyAustin, filters: null }],
			[other]: [{ id: 'b', slug: 'b', filter: legacyAustin, filters: null }]
		});

		expect((await convertAllBucketFilters()).converted).toBe(2);
		const contexts = mockClient.query.mock.calls.filter((c) =>
			String(c[0]).startsWith('SET LOCAL')
		);
		expect(contexts.map((c) => c[0])).toEqual([
			`SET LOCAL app.current_org_id = '${ORG}'`,
			`SET LOCAL app.current_org_id = '${other}'`
		]);
	});

	it('finds nothing to do when there are no buckets', async () => {
		answer([ORG], {});

		expect(await convertAllBucketFilters()).toEqual({ converted: 0, alreadyDone: 0, failed: [] });
	});
});

describe('queryBucketEntitiesPage', () => {
	const austin = {
		operator: 'AND' as const,
		filters: [{ item: 'city', operation: 'equals' as const, value: 'Austin' }]
	};
	const rows = [{ id: 'a' }];

	/**
	 * Answers like Postgres with `total` matches: the page query returns `rows` with the total on
	 * each, or nothing past the end; the plain count returns `total`.
	 */
	function answer(total: number) {
		mockClient.query.mockImplementation(async (text: string, values: unknown[]) => {
			if (text.includes('MATERIALIZED')) {
				const offset = values[values.length - 1] as number;
				return {
					rows: offset < total ? rows.map((r) => ({ ...r, total_count: String(total) })) : []
				};
			}
			return { rows: [{ count: String(total) }] };
		});
	}
	const pageCalls = () =>
		mockClient.query.mock.calls.filter((c) => String(c[0]).includes('MATERIALIZED'));
	const pageCall = () => pageCalls()[0];
	const run = (page: number, kind: 'locations' | 'people' = 'locations', size?: number) =>
		queryBucketEntitiesPage(
			mockClient as never,
			ORG,
			kind,
			kind === 'locations' ? austin : { operator: 'AND', filters: [] },
			page,
			size
		);

	beforeEach(() => answer(250));

	it('returns the rows with the total, page, and page size', async () => {
		expect(await run(2)).toEqual({ items: rows, totalCount: 250, page: 2, pageSize: 100 });
	});

	it('gets the page and the total in one query that finds the matches before sorting them', async () => {
		await run(2);

		expect(mockClient.query).toHaveBeenCalledTimes(1);
		expect(String(pageCall()[0])).toContain('WITH matches AS MATERIALIZED (');
		expect(String(pageCall()[0])).toContain('COUNT(*) OVER ()');
	});

	it('selects the columns the locations page shows', async () => {
		await run(1);

		const [sql, params] = mockClient.query.mock.calls[0];
		expect(String(sql)).toContain(
			'MATERIALIZED (SELECT vl.id, vl.name, vl.address_line_1, vl.address_line_2, vl.city, vl.state_or_region, vl.postal_code' +
				' FROM universe.v_contacts vl WHERE (lower(vl.city) = lower($1)))'
		);
		expect(String(sql)).not.toContain(';');
		expect(params).toEqual(['Austin', 100, 0]);
	});

	it('selects the columns the people page shows', async () => {
		await run(1, 'people');

		expect(String(mockClient.query.mock.calls[0][0])).toContain(
			'SELECT vp.id, vp.first_name, vp.last_name, vp.email, vp.phone, vp.dob FROM universe.v_people vp'
		);
	});

	it('orders each kind with an id tiebreak, so pages cannot repeat or skip a row', async () => {
		await run(1);
		expect(String(pageCall()[0])).toContain(
			'ORDER BY name NULLS LAST, address_line_1 NULLS LAST, id LIMIT $2 OFFSET $3'
		);

		mockClient.query.mockClear();
		await run(1, 'people');
		expect(String(pageCall()[0])).toContain(
			'ORDER BY last_name NULLS LAST, first_name NULLS LAST, id LIMIT $1 OFFSET $2'
		);
	});

	it('offsets by whole pages', async () => {
		await run(3);

		expect(pageCall()[1]).toEqual(['Austin', 100, 200]);
	});

	it('honors a page size', async () => {
		await run(2, 'locations', 10);

		expect(pageCall()[1]).toEqual(['Austin', 10, 10]);
	});

	it.each([
		['past the end', 99, 3],
		['zero', 0, 1],
		['negative', -4, 1],
		['not a number', NaN, 1]
	])('clamps a page number %s', async (_name, requested, expected) => {
		expect((await run(requested)).page).toBe(expected);
	});

	it('returns page 1 when nothing matches', async () => {
		answer(0);

		expect(await run(5)).toEqual({ items: [], totalCount: 0, page: 1, pageSize: 100 });
		expect(pageCalls()).toHaveLength(1);
	});

	it('counts, then fetches the last page, for a page past the end', async () => {
		expect(await run(99)).toEqual({ items: rows, totalCount: 250, page: 3, pageSize: 100 });
		expect(pageCalls().map((c) => c[1])).toEqual([
			['Austin', 100, 9800],
			['Austin', 100, 200]
		]);
	});
});

describe('finding a bucket by slug', () => {
	const rowOf = (change = {}) => ({
		id: BUCKET,
		org_id: ORG,
		name: 'Voters',
		slug: 'voters',
		filter: null,
		filters: stored,
		created_at: 'then',
		...change
	});

	it('returns the bucket with its filters', async () => {
		stub(() => ({ rowCount: 1, rows: [rowOf()] }));

		expect(await findBucketBySlug(mockClient as never, ORG, 'voters')).toEqual({
			id: BUCKET,
			name: 'Voters',
			slug: 'voters',
			filters: stored
		});
		expect(sqlRun('WHERE org_id = $1 AND slug = $2')![1]).toEqual([ORG, 'voters']);
	});

	it('returns null when the organization has no such bucket', async () => {
		stub(() => ({ rowCount: 0, rows: [] }));

		expect(await findBucketBySlug(mockClient as never, ORG, 'nope')).toBeNull();
	});

	it('converts an old filter on the way', async () => {
		stub((sql) =>
			sql.startsWith('SELECT id, org_id')
				? { rowCount: 1, rows: [rowOf({ filter: legacyAustin, filters: null })] }
				: { rowCount: 1, rows: [] }
		);

		const bucket = await findBucketBySlug(mockClient as never, ORG, 'voters');

		expect(bucket?.filters.locations?.filters).toHaveLength(1);
	});

	it('answers 422, saying why, for a bucket that cannot be converted', async () => {
		stub(() => ({ rowCount: 1, rows: [rowOf({ filter: legacyBroken, filters: null })] }));

		await expect(findBucketBySlug(mockClient as never, ORG, 'voters')).rejects.toMatchObject({
			status: 422
		});
	});
});

describe('listBucketNavigation', () => {
	it('lists the buckets by name with the kinds of record each includes', async () => {
		stub(() => ({
			rowCount: 2,
			rows: [
				{ id: 'a', name: 'A', slug: 'a', filter: null, filters: stored },
				{ id: 'b', name: 'B', slug: 'b', filter: legacyBroken, filters: null }
			]
		}));

		const nav = await listBucketNavigation(mockClient as never, ORG);

		expect(nav).toEqual([
			{
				id: 'a',
				name: 'A',
				slug: 'a',
				filter: { people: { enabled: false }, locations: { enabled: true } }
			},
			// Kept in the list, with nothing to open
			{
				id: 'b',
				name: 'B',
				slug: 'b',
				filter: { people: { enabled: false }, locations: { enabled: false } }
			}
		]);
		expect(String(sqlRun('FROM universe.bucket WHERE org_id = $1')![0])).toContain('ORDER BY name');
	});

	it('keeps a bucket whose saved filters are no longer valid, instead of failing every staff page', async () => {
		stub(() => ({
			rowCount: 2,
			rows: [
				{ id: 'a', name: 'A', slug: 'a', filter: null, filters: stored },
				{ id: 'b', name: 'B', slug: 'b', filter: null, filters: invalidFilters }
			]
		}));

		const nav = await listBucketNavigation(mockClient as never, ORG);

		expect(nav).toEqual([
			{
				id: 'a',
				name: 'A',
				slug: 'a',
				filter: { people: { enabled: false }, locations: { enabled: true } }
			},
			{
				id: 'b',
				name: 'B',
				slug: 'b',
				filter: { people: { enabled: false }, locations: { enabled: false } }
			}
		]);
	});
});

describe('converting buckets whose stored filter is malformed', () => {
	const attemptNode = {
		v: 1,
		people: { enabled: false, query: null },
		locations: {
			enabled: true,
			query: {
				select: ['vl.id'],
				from: 'universe.v_contacts vl',
				where: {
					type: 'group',
					connector: 'AND',
					negate: false,
					children: [{ type: 'attempt', op: 'not_attempted', scope: 'latest', negate: false }]
				}
			}
		}
	};

	function answer(rows: unknown[]) {
		mockClient.query.mockImplementation(async (text: string) => {
			if (text.includes('FROM auth.organization')) return { rows: [{ id: ORG }] };
			if (text.includes('SELECT id, slug, filter, filters')) return { rows };
			return { rowCount: 1, rows: [] };
		});
	}

	it('reports an unknown kind of condition and finishes the rest', async () => {
		answer([
			{ id: 'odd', slug: 'unvisited-places', filter: attemptNode, filters: null },
			{ id: 'good', slug: 'good', filter: legacyAustin, filters: null }
		]);

		const report = await convertAllBucketFilters();

		expect(report.converted).toBe(1);
		expect(report.failed).toEqual([
			expect.objectContaining({
				slug: 'unvisited-places',
				reason: expect.stringContaining('"attempt"')
			})
		]);
	});

	it('reports a format it does not know, instead of emptying the bucket', async () => {
		answer([{ id: 'odd', slug: 'all', filter: { v: 1, input: {} }, filters: null }]);

		const report = await convertAllBucketFilters();

		expect(report.converted).toBe(0);
		expect(report.failed).toEqual([expect.objectContaining({ slug: 'all' })]);
		expect(
			mockClient.query.mock.calls.some((c) => String(c[0]).includes('UPDATE universe.bucket'))
		).toBe(false);
	});

	it('reports an unexpected error as a failure, so one bucket cannot stop the migration', async () => {
		const explodes = {
			v: 1,
			people: { enabled: false, query: null },
			get locations(): never {
				throw new TypeError('boom');
			}
		};
		const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
		answer([
			{ id: 'bad', slug: 'bad', filter: explodes, filters: null },
			{ id: 'good', slug: 'good', filter: legacyAustin, filters: null }
		]);

		const report = await convertAllBucketFilters();

		expect(report.converted).toBe(1);
		expect(report.failed).toEqual([
			expect.objectContaining({ slug: 'bad', reason: 'unexpected error while converting: boom' })
		]);
		quiet.mockRestore();
	});
});

describe('findBucketForPage', () => {
	const rowOf = (change = {}) => ({
		id: BUCKET,
		org_id: ORG,
		name: 'Voters',
		slug: 'voters',
		filter: null,
		filters: stored,
		created_at: 'then',
		...change
	});

	it('returns the bucket with its filters and no problem', async () => {
		stub(() => ({ rowCount: 1, rows: [rowOf()] }));

		expect(await findBucketForPage(mockClient as never, ORG, 'voters')).toEqual({
			id: BUCKET,
			name: 'Voters',
			slug: 'voters',
			filters: stored,
			problem: null
		});
	});

	it('returns null when the organization has no such bucket', async () => {
		stub(() => ({ rowCount: 0, rows: [] }));

		expect(await findBucketForPage(mockClient as never, ORG, 'nope')).toBeNull();
	});

	it('still returns a bucket whose old filter cannot be converted, saying why, so it can be rebuilt', async () => {
		stub(() => ({ rowCount: 1, rows: [rowOf({ filter: legacyBroken, filters: null })] }));

		const bucket = await findBucketForPage(mockClient as never, ORG, 'voters');

		expect(bucket).toMatchObject({ id: BUCKET, name: 'Voters', filters: null });
		expect(bucket?.problem).toContain('could not be converted');
		expect(sqlRun('UPDATE universe.bucket SET filters')).toBeUndefined();
	});

	it('still returns a bucket whose saved filters are no longer valid, saying why, so it can be rebuilt', async () => {
		stub(() => ({ rowCount: 1, rows: [rowOf({ filters: invalidFilters })] }));

		const bucket = await findBucketForPage(mockClient as never, ORG, 'voters');

		expect(bucket).toMatchObject({ id: BUCKET, name: 'Voters', filters: null });
		expect(bucket?.problem).toContain('no longer valid');
	});

	it('converts an old filter on the way, as the strict version does', async () => {
		stub((sql) =>
			sql.startsWith('SELECT id, org_id')
				? { rowCount: 1, rows: [rowOf({ filter: legacyAustin, filters: null })] }
				: { rowCount: 1, rows: [] }
		);

		const bucket = await findBucketForPage(mockClient as never, ORG, 'voters');

		expect(bucket?.filters?.locations?.filters).toHaveLength(1);
		expect(bucket?.problem).toBeNull();
	});
});

describe('getBucketPage', () => {
	const row = {
		id: BUCKET,
		org_id: ORG,
		name: 'Voters',
		slug: 'voters',
		filter: null,
		filters: stored,
		created_at: 'then'
	};

	it('answers 404 when the organization has no bucket by that slug', async () => {
		stub(() => ({ rowCount: 0, rows: [] }));

		await expect(getBucketPage('u1', ORG, 'nope')).rejects.toMatchObject({ status: 404 });
	});

	it('returns the bucket without counting its locations', async () => {
		stub(() => ({ rowCount: 1, rows: [row] }));

		const page = await getBucketPage('u1', ORG, 'voters');

		expect(page.bucket).toMatchObject({ id: BUCKET, slug: 'voters', problem: null });
		expect(sqlRun('COUNT(*)')).toBeUndefined();
	});
});

describe('countBucketLocations', () => {
	it("counts the bucket's location matches within its org", async () => {
		stub((sql) =>
			sql.includes('COUNT(*)')
				? { rowCount: 1, rows: [{ count: '7' }] }
				: { rowCount: 1, rows: [{ id: BUCKET, filter: null, filters: stored }] }
		);

		expect(await countBucketLocations('u1', BUCKET)).toBe(7);
		expect(sqlRun('SELECT id, org_id')![1]).toEqual([BUCKET, ORG]);
	});

	it('is null for a bucket without locations', async () => {
		stub(() => ({
			rowCount: 1,
			rows: [{ id: BUCKET, filter: null, filters: { ...stored, locations: null } }]
		}));

		expect(await countBucketLocations('u1', BUCKET)).toBeNull();
		expect(sqlRun('COUNT(*)')).toBeUndefined();
	});
});

describe('getBucketNavigation', () => {
	it("lists the org's buckets", async () => {
		stub(() => ({ rowCount: 0, rows: [] }));

		expect(await getBucketNavigation('u1', ORG)).toEqual([]);
		expect(sqlRun('FROM universe.bucket WHERE org_id')![1]).toEqual([ORG]);
	});
});
