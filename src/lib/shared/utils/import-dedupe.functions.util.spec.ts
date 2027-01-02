import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { matchKey, merge } = require(
	'../../../../functions/packages/imports/import-contacts/dedupe.js'
);

const address = {
	premises_number: '1',
	thoroughfare_name: 'Main',
	thoroughfare_type: 'St',
	locality: 'Arlington',
	country_code: 'US',
	latitude: 38.9,
	longitude: -77.1
};
const row = { address, metadata: { name: 'Ada' } };

describe('matchKey', () => {
	it('ignores case and spacing', () => {
		const other = {
			address: { ...address, thoroughfare_name: ' MAIN ', latitude: 0 },
			metadata: { name: 'ada ' }
		};

		expect(matchKey(other, ['address', 'name'])).toBe(matchKey(row, ['address', 'name']));
	});

	it('tells apart two people at one address', () => {
		const other = { address, metadata: { name: 'Grace' } };

		expect(matchKey(other, ['address', 'name'])).not.toBe(matchKey(row, ['address', 'name']));
	});

	it('compares coordinates when there is no address text', () => {
		const pin = { premises_name: 'Unnamed place', country_code: 'US', latitude: 1, longitude: 2 };

		expect(matchKey({ address: pin, metadata: {} }, ['address'])).not.toBe(
			matchKey({ address: { ...pin, latitude: 3 }, metadata: {} }, ['address'])
		);
	});

	it('matches nothing when every chosen field is blank, or only the id is chosen', () => {
		expect(matchKey(row, ['email'])).toBeNull();
		expect(matchKey(row, ['contact_id'])).toBeNull();
	});
});

describe('merge', () => {
	const current = { address, metadata: { name: 'Ada', phone: '555' } };

	it('keeps what a blank cell would erase, and notices no change', () => {
		expect(merge(current, row)).toMatchObject({ changed: false, moved: false });
	});

	it('overwrites with values and moves to a different address', () => {
		const next = merge(current, {
			address: { ...address, premises_number: '2' },
			metadata: { name: 'Ada L' }
		});

		expect(next).toMatchObject({
			changed: true,
			moved: true,
			metadata: { name: 'Ada L', phone: '555' }
		});
	});
});
