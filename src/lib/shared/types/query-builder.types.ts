// --- Join type ---

export type JoinNode = {
	type: 'INNER' | 'LEFT' | 'RIGHT' | 'FULL';
	table: string;
	on: {
		leftColumn: string;
		op: string;
		rightColumn: string;
	};
};

// --- WHERE tree types ---

export type ConditionNode = {
	type: 'condition';
	column: string;
	op: string;
	negate: boolean;
	value?: any;
	value2?: any; // BETWEEN upper bound
};

export type GroupNode = {
	type: 'group';
	connector: 'AND' | 'OR';
	negate: boolean;
	children: WhereNode[];
};

export type WhereNode = ConditionNode | GroupNode;

/** A single query inside the Queries wrapper. */
export type SingleQuery = {
	select: string[];
	from: string;
	joins?: JoinNode[];
	where?: GroupNode;
};

export interface ColumnSchema {
	name: string;
	type: string;
	nullable: boolean;
}

export interface TableSchema {
	schema: string;
	name: string;
	columns: ColumnSchema[];
}
