export type Status = 'active' | 'suspended' | 'deleted' | 'missing';

export interface RequestShape {
	path: string;
	body?: Record<string, unknown> | null;
	query?: Record<string, unknown> | null;
}
