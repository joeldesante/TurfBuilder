import { Environment, type ParseResult } from "@marcbachmann/cel-js";
import { z } from "zod";

export interface AbacPolicy<C = ParseResult> {
	name: string;
	effect: "allow" | "deny";
	actions: Array<string>;
	condition: C;
}

export const abacPolicyFileSchema = z.object({
	policy: z
		.array(
			z.object({
				name: z.string().min(1),
				effect: z.enum(["allow", "deny"]),
				actions: z
					.array(
						z
							.string()
							.min(1)
							.lowercase()
							.refine((action) => action === action.trim(), {
								message: "Action must not have leading or trailing whitespace"
							})
					)
					.min(1)
					.refine((actions) => new Set(actions).size === actions.length, {
						message: "Actions must be unique"
					}),
				condition: z.string().min(1)
			})
		)
		.default([])
});

export class AbacResourceGrantee {
	constructor(
		public uuid: string,
		public type: "user" | "role",
		public authorizedActions: Array<string>
	) {}
}

export class AbacSubject {
	constructor(
		public uuid: string,
		public roles: Array<string>	// Array of UUID's
	) {}
}

export class AbacResource {
	constructor(
		public uuid: string,
		public grantees: Array<AbacResourceGrantee>
	) {}
}

export const policiesEnvironment = new Environment()
	.registerType("Grantee", {
		fields: {
			uuid: "string",
			type: "string",
			authorizedActions: "list<string>"
		},
		ctor: AbacResourceGrantee
	})
	.registerType("Subject", {
		fields: {
			uuid: "string",
			roles: "list<string>"
		},
		ctor: AbacSubject
	})
	.registerType("Resource", {
		fields: {
			uuid: "string",
			grantees: "list<Grantee>"
		},
		ctor: AbacResource
	})
	.registerVariable('subject', 'Subject')
	.registerVariable('resource', 'Resource')
	.registerVariable('action', 'string');
