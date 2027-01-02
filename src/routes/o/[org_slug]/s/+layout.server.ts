import { redirect } from '@sveltejs/kit';
import { ruleRefusal } from '$lib/server/services/access/rules.service';
import { getActivePlugins } from '$lib/server/services/extensions/plugins.service';
import { getBucketNavigation } from '$lib/server/services/contacts/buckets.service';
import { getNavAccess } from '$lib/server/services/access/nav-access.service';
import { BETA_BANNER_COOKIE } from '$components/feedback/beta-banner/BetaBanner.svelte';
import { isEmailVerificationDisabled } from '$lib/server/utils/security.util';

export async function load({ locals, parent, cookies }) {
	const parentData = await parent();

	if (!locals.user) {
		throw redirect(303, '/auth/signin');
	}

	if (!locals.organization) {
		throw redirect(303, '/orgs');
	}

	const verified = locals.user.emailVerified || isEmailVerificationDisabled();
	if (ruleRefusal('verified_area:enter', { verified: !!verified })) {
		throw redirect(303, '/auth/verify-email');
	}

	const [activePlugins, buckets, navAccess] = await Promise.all([
		getActivePlugins(locals.organization.id),
		getBucketNavigation(locals.user.id, locals.organization.id),
		getNavAccess(locals.user.id, locals.organization.id)
	]);

	return {
		...parentData,
		organization: locals.organization,
		buckets,
		navAccess,
		betaBannerDismissed: cookies.get(BETA_BANNER_COOKIE) === '1',
		activePlugins: activePlugins.map((p) => ({
			slug: p.manifest.slug,
			name: p.manifest.name,
			navEntries: p.manifest.navEntries?.(locals.organization!.slug) ?? []
		}))
	};
}
