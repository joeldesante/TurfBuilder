import type { Granularity } from '$lib/shared/types/charts.types';

export interface Window {
	from: Date;
	to: Date;
	granularity: Granularity;
}
