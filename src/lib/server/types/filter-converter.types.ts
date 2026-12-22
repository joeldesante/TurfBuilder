import type { ConditionNode } from '$lib/shared/types/query-builder.types';

// ---------------------------------------------------------------------------
// Column + qualifier mappings
// ---------------------------------------------------------------------------

export type BuiltCondition = Pick<ConditionNode, 'column' | 'op' | 'negate' | 'value'>;
