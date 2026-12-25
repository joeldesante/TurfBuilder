import { describe, it, expect, vi } from 'vitest';
import { Cache } from './cache.util';

function setup(ttlMs = 5000) {
	let time = 1000;
	const cache = new Cache<string>(ttlMs, () => time);
	return { cache, advance: (ms: number) => (time += ms) };
}

describe('Cache', () => {
	it('loads once and then serves the cached value', async () => {
		const { cache } = setup();
		const load = vi.fn().mockResolvedValue('a');

		expect(await cache.load('k', load)).toBe('a');
		expect(await cache.load('k', load)).toBe('a');
		expect(load).toHaveBeenCalledTimes(1);
	});

	it('loads again once the ttl has passed', async () => {
		const { cache, advance } = setup(5000);
		const load = vi.fn().mockResolvedValueOnce('old').mockResolvedValueOnce('new');

		await cache.load('k', load);
		advance(4999);
		expect(await cache.load('k', load)).toBe('old');
		advance(1);
		expect(await cache.load('k', load)).toBe('new');
	});

	it('keeps keys apart', async () => {
		const { cache } = setup();

		expect(await cache.load('a', async () => '1')).toBe('1');
		expect(await cache.load('b', async () => '2')).toBe('2');
	});

	it('shares one load between concurrent callers', async () => {
		const { cache } = setup();
		const load = vi.fn().mockResolvedValue('a');

		await Promise.all([cache.load('k', load), cache.load('k', load)]);
		expect(load).toHaveBeenCalledTimes(1);
	});

	it('does not cache a failed load', async () => {
		const { cache } = setup();
		const load = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce('ok');

		await expect(cache.load('k', load)).rejects.toThrow('down');
		expect(await cache.load('k', load)).toBe('ok');
	});

	it('delete and clear force a reload', async () => {
		const { cache } = setup();
		const load = vi.fn().mockResolvedValueOnce('1').mockResolvedValueOnce('2').mockResolvedValueOnce('3');

		await cache.load('k', load);
		cache.delete('k');
		expect(await cache.load('k', load)).toBe('2');
		cache.clear();
		expect(await cache.load('k', load)).toBe('3');
	});
});
