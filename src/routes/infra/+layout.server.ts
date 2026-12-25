import { error, redirect } from '@sveltejs/kit';
import { isEmailVerificationDisabled } from '$lib/server/utils/security.util';

export async function load({ locals, parent }) {
	const parentData = await parent();

	if (!locals.user) {
		throw redirect(303, '/auth/signin');
	}

	if (!locals.user.emailVerified && !isEmailVerificationDisabled()) {
		throw redirect(303, '/auth/verify-email');
	}

	// Null when no system grant opens any infra page. Each page checks its own.
	if (!parentData.infraMenu) {
		throw error(403, 'You do not have permission to do this');
	}

	return {
		...parentData,
		user: locals.user
	};
}
