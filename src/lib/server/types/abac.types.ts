import { Environment, type ParseResult } from '@marcbachmann/cel-js';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import { AbacResourceGrantee, AbacSubject, AbacResource } from './abac-entities.types';

export { AbacResourceGrantee, AbacSubject, AbacResource };

export interface AbacPolicy<C = ParseResult> {
	name: string;
	effect: 'allow' | 'deny';
	actions: Array<string>;
	condition: C;
	/** What someone refused by this policy is told, when it can be said plainly. */
	message?: string;
	/** The HTTP status that goes with `message`. */
	status?: 400 | 403 | 409 | 429;
}

/** Why a policy said no, for the person told. */
export interface Refusal {
	status: 400 | 403 | 409 | 429;
	message: string;
}

/** A policy's decision, and why when a policy that refused says why. */
export interface AbacJudgement {
	allowed: boolean;
	refusal?: Refusal;
}

export const abacPolicyFileSchema = z.object({
	policy: z
		.array(
			z.object({
				name: z.string().min(1),
				effect: z.enum(['allow', 'deny']),
				message: z.string().min(1).optional(),
				status: z
					.union([z.literal(400), z.literal(403), z.literal(409), z.literal(429)])
					.optional(),
				actions: z
					.array(
						z
							.string()
							.min(1)
							.lowercase()
							.refine((action) => action === action.trim(), {
								message: 'Action must not have leading or trailing whitespace'
							})
					)
					.min(1)
					.refine((actions) => new Set(actions).size === actions.length, {
						message: 'Actions must be unique'
					}),
				condition: z.string().min(1)
			})
		)
		.default([])
});

export const policiesEnvironment = new Environment()
	.registerType('Grantee', {
		fields: {
			uuid: 'string',
			type: 'string',
			authorizedActions: 'list<string>',
			deniedActions: 'list<string>',
			inBucket: 'bool',
			onResource: 'bool'
		},
		ctor: AbacResourceGrantee
	})
	.registerType('Subject', {
		fields: {
			uuid: 'string',
			roles: 'list<string>',
			rank: 'double',
			owner: 'bool',
			admin: 'bool',
			everyone: 'string'
		},
		ctor: AbacSubject
	})
	.registerType('Resource', {
		fields: {
			uuid: 'string',
			grantees: 'list<Grantee>',
			attributes: 'map<string, dyn>'
		},
		ctor: AbacResource
	})
	.registerVariable('subject', 'Subject')
	.registerVariable('resource', 'Resource')
	.registerVariable('action', 'string');

/** The verbs every resource handle accepts. Listing is `read`; soft-deleting is `delete`. */
export type CrudVerb = 'create' | 'read' | 'update' | 'delete';

/** Who a grant is for: one user, or every member of a role. */
export interface AbacGrantee {
	type: 'user' | 'role';
	id: string;
}

/** One row of public.abac_grant as the guard reads it. */
export interface AbacGrantRow {
	grantee_type: 'user' | 'role';
	grantee_id: string;
	actions: string[];
	/** The type it is about, or '*'; read where grants of several types are combined. */
	resource_type?: string;
	/** Actions this grant takes away. */
	denied?: string[];
	/** Set when the grant is about one resource. */
	resource_id?: string | null;
	/** Set when the grant only counts inside one bucket. */
	bucket_id?: string | null;
}

/**
 * The access check for one resource type, made with `abacResource`. Each
 * service declares its handles once at the top of the file.
 */
export interface AbacHandle<Verb extends string> {
	/** The resource type, such as `survey`. */
	readonly type: string;
	/**
	 * Throws unless the user may perform `verb` on the resource. A null
	 * `resourceId` checks the type as a whole (listing, creating), where only
	 * grants on every resource of the type count. A denied `read` of one
	 * resource answers 404, anything else denied 403. `context` adds attributes
	 * about the request itself, such as where a role is being moved to.
	 */
	require(
		userId: string,
		orgId: string,
		resourceId: string | null,
		verb: Verb,
		context?: Record<string, unknown>
	): Promise<void>;
	/** Whether `require` would pass, for showing only what the user may see. */
	can(
		userId: string,
		orgId: string,
		resourceId: string | null,
		verb: Verb,
		context?: Record<string, unknown>
	): Promise<boolean>;
	/**
	 * Grants `verbs` on one resource (or, with a null `resourceId`, on every
	 * resource of the type) inside the caller's transaction, adding to any
	 * grant the grantee already has there.
	 */
	grant(
		client: PoolClient,
		orgId: string,
		resourceId: string | null,
		grantee: AbacGrantee,
		verbs: Verb[]
	): Promise<void>;
}

/**
 * The access check for a platform resource type that belongs to no org, made
 * with `abacSystemResource`. Only system-wide grants count: being an admin of
 * an org gives nothing here.
 */
export interface AbacSystemHandle<Verb extends string> {
	/** The resource type, such as `system_setting`. */
	readonly type: string;
	/** Throws 403 unless the user may perform `verb` on the type. */
	require(userId: string, verb: Verb): Promise<void>;
	/** Whether `require` would pass, for showing only what the user may see. */
	can(userId: string, verb: Verb): Promise<boolean>;
	/**
	 * Grants `verbs` on the type to a user, adding to any they already have.
	 * `client` must come from `withTransaction`: row-level security refuses a
	 * system grant while an org is set. The caller checks who may do this.
	 */
	grant(client: PoolClient, userId: string, verbs: Verb[]): Promise<void>;
}

export type Grant = { grantee_type: 'user' | 'role'; grantee_id: string; actions: string[] };

/** The roles someone holds in an org, as the policies see them. */
export interface HeldRoles {
	ids: string[];
	rank: number;
	owner: boolean;
	/** The role every member holds, or '' for none. */
	everyoneId: string;
	admin: boolean;
}

/** What a user's checks in one org are decided from. */
export interface OrgAccess {
	held: HeldRoles;
	/** Every grant to the user or to a role they hold. */
	grants: AbacGrantRow[];
}
