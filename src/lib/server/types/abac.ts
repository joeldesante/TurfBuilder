import { Environment, type ParseResult } from "@marcbachmann/cel-js";

export interface AbacPolicy<C = ParseResult> {
	name: string;
	effect: "allow" | "deny";
	actions: Array<string>;
	condition: C;
}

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
