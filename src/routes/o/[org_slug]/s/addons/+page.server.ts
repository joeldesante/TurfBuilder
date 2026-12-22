import { getAllPlugins } from '$plugins/registry';
import { getActivePlugins } from '$lib/server/services/extensions/plugins.service';

export async function load({ locals }) {
	const allPlugins = getAllPlugins();
	const activePlugins = await getActivePlugins(locals.organization!.id);
	const activeBySlug = new Map(activePlugins.map((p) => [p.manifest.slug, p]));

	return {
		plugins: allPlugins.map((manifest) => {
			const installed = activeBySlug.get(manifest.slug);
			return {
				slug: manifest.slug,
				name: manifest.name,
				description: manifest.description,
				version: manifest.version,
				installed: !!installed,
				enabled: !!installed
			};
		})
	};
}
