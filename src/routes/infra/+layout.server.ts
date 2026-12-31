import { redirect } from '@sveltejs/kit';
import { requireRule, ruleRefusal } from '$lib/server/services/access/rules.service';
import { isEmailVerificationDisabled } from '$lib/server/utils/security.util';

export async function load({ locals, parent }) {
	const parentData = await parent();

	if (!locals.user) {
		throw redirect(303, '/auth/signin');
	}

	const verified = locals.user.emailVerified || isEmailVerificationDisabled();
	if (ruleRefusal('verified_area:enter', { verified: !!verified })) {
		throw redirect(303, '/auth/verify-email');
	}

	// Null when no system grant opens any infra page. Each page checks its own.
	requireRule('infra:open', { any_page: !!parentData.infraMenu });

	return {
		...parentData,
		user: locals.user
	};
}
