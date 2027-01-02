import type { Filter } from '$lib/shared/types/filters.types';

/** What a handler needs to write SQL for one filter. */
export interface Context {
	/** The alias of the entity view in the query, such as `vl`. */
	alias: string;
	/** Registers a value as a query parameter and returns its placeholder. */
	param: (value: unknown) => string;
	/** The parameters registered so far, in placeholder order. */
	params: unknown[];
	/**
	 * The placeholder for the organization's id, for every org-scoped table a
	 * subquery joins. Registered on first use only: Postgres refuses a query with
	 * a parameter it never reads.
	 */
	org: () => string;
	/** Drops the parameters from `length` on, for SQL that was discarded. */
	truncate: (length: number) => void;
}

export interface Handler {
	/** SQL for the filter, with every value passed through `ctx.param`. */
	build: (filter: Filter, ctx: Context) => string;
}

// ---------------------------------------------------------------------------
// Compiler
// ---------------------------------------------------------------------------

/** What a filter or group compiles to: SQL, or a constant when it settles the question by itself. */
export type Compiled = string | boolean;

export interface BuildFilterOptions {
	/**
	 * The organization the query runs for. Every org-scoped table a subquery
	 * joins is filtered by it, alongside row-level security.
	 */
	orgId: string;
	/** Columns of the entity view to select. Defaults to `id` and `source`. */
	columns?: readonly string[];
}
