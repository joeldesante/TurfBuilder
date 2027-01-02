import { describe, expect, it } from 'vitest';
import { checkSignUpName, MAX_NAME_LENGTH } from './sign-up-name.util';

describe('checkSignUpName', () => {
	it('allows a name up to the limit', () => {
		expect(() => checkSignUpName('a'.repeat(MAX_NAME_LENGTH))).not.toThrow();
	});

	it('refuses a longer one', () => {
		expect(() => checkSignUpName('a'.repeat(MAX_NAME_LENGTH + 1))).toThrow(
			'Names are at most 100 characters.'
		);
	});
});
