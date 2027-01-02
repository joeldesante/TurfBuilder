import { getTurfMap } from '$lib/server/services/canvassing/canvass.service';

export async function load({ locals, params }) {
	return getTurfMap(locals.user!.id, params.id);
}
