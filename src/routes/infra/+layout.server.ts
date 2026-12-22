import { redirect } from '@sveltejs/kit';
import { isEmailVerificationDisabled } from '$lib/server/utils/security.util';

export async function load({ locals, parent }) {
	const parentData = await parent();

	if (!locals.user) {
		throw redirect(303, '/auth/signin');
	}

	if (!locals.user.emailVerified && !isEmailVerificationDisabled()) {
		throw redirect(303, '/auth/verify-email');
	}

	return {
		...parentData,
		user: locals.user
	};
}
