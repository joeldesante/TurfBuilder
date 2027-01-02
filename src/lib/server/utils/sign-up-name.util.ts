import { APIError } from 'better-auth/api';

/** The longest name an account may have, the same limit the infra panel sets. */
export const MAX_NAME_LENGTH = 100;

/** Refuses a new account whose name is too long. Names go into the emails we send to an address nobody has verified yet. */
export function checkSignUpName(name: string): void {
	if (name.length > MAX_NAME_LENGTH) {
		throw new APIError('BAD_REQUEST', {
			message: `Names are at most ${MAX_NAME_LENGTH} characters.`
		});
	}
}
