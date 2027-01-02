/**
 * A small in-memory cache.
 *
 * `load` shares one in-flight load between concurrent callers, and a
 * failed load is never cached, so the next call tries again.
 */
export class Cache<Value> {
	private readonly entries = new Map<string, { value: Promise<Value>; expiresAt: number }>();

	constructor(
		private readonly ttlMs: number,
		private readonly now: () => number = Date.now
	) {}

	/** The cached value for `key`, or the result of `loader()` stored under it for the next `ttlMs`. */
	load(key: string, loader: () => Promise<Value>): Promise<Value> {
		const entry = this.entries.get(key);
		if (entry && entry.expiresAt > this.now()) return entry.value;

		const value = loader();
		this.entries.set(key, { value, expiresAt: this.now() + this.ttlMs });
		value.catch(() => {
			// Only drop our own entry: a newer load may already have replaced it.
			if (this.entries.get(key)?.value === value) this.entries.delete(key);
		});
		return value;
	}

	/** Forgets one key. */
	delete(key: string): void {
		this.entries.delete(key);
	}

	/** Forgets every key. */
	clear(): void {
		this.entries.clear();
	}
}
