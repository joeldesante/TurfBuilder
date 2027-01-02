/**
 * Lint rules that keep every service behind an access check (TB-275).
 *
 * A service declares a handle per resource type at the top of the file and
 * calls its `require` in every exported function:
 *
 *   const surveys = abacResource('survey');
 *   export async function deleteSurvey(userId, surveyId) {
 *     await surveys.require(userId, orgId, surveyId, 'delete');
 *   }
 *
 * Platform resources that belong to no org use abacSystemResource instead.
 *
 * A function that is open on purpose says so with `@abac-public <reason>` in
 * its doc comment. A module with no org data at all (mail, storage, rendering)
 * says so once, anywhere in the file, with `@abac-public-file <reason>`.
 */

const RESOURCE_TYPE = /^[a-z][a-z0-9_]*$/;
const HANDLE_FACTORIES = new Set(['abacResource', 'abacSystemResource']);
const PUBLIC_TAG = /@abac-public(?!-file)\b(.*)/;
const PUBLIC_FILE_TAG = /@abac-public-file\b(.*)/;

/** The reason after `tag` in the comments, '' for a bare tag, or null for no tag. */
function publicReason(comments, tag = PUBLIC_TAG) {
	for (const comment of comments) {
		const match = tag.exec(comment.value);
		if (match) return match[1].replace(/\*\/?/g, '').trim();
	}
	return null;
}

function isAbacResourceCall(node) {
	return (
		node?.type === 'CallExpression' &&
		node.callee.type === 'Identifier' &&
		HANDLE_FACTORIES.has(node.callee.name)
	);
}

/** @type {import('eslint').Rule.RuleModule} */
const handleDeclaration = {
	meta: {
		type: 'problem',
		docs: {
			description:
				'abacResource handles are top-level consts with a literal, lowercase resource type'
		},
		schema: []
	},
	create(context) {
		return {
			CallExpression(node) {
				if (!isAbacResourceCall(node)) return;

				const declarator = node.parent;
				const declaration = declarator?.parent;
				const topLevel =
					declarator?.type === 'VariableDeclarator' &&
					declaration?.type === 'VariableDeclaration' &&
					declaration.kind === 'const' &&
					declaration.parent?.type === 'Program';
				if (!topLevel) {
					context.report({ node, message: 'Declare abacResource handles as a top-level const.' });
				}

				const [type] = node.arguments;
				if (
					type?.type !== 'Literal' ||
					typeof type.value !== 'string' ||
					!RESOURCE_TYPE.test(type.value)
				) {
					context.report({
						node,
						message:
							'The resource type must be a string literal of lowercase letters, digits and _.'
					});
				}
			}
		};
	}
};

/** @type {import('eslint').Rule.RuleModule} */
const requireGuard = {
	meta: {
		type: 'problem',
		docs: {
			description: 'Every exported service function checks access or is marked @abac-public'
		},
		schema: []
	},
	create(context) {
		const source = context.sourceCode;
		const handles = new Set();
		let fileReason = null;

		/** Exported functions: `export function f` and `export const f = () => ...`. */
		function exportedFunctions(program) {
			const found = [];
			for (const statement of program.body) {
				if (statement.type !== 'ExportNamedDeclaration' || !statement.declaration) continue;
				const declaration = statement.declaration;
				if (declaration.type === 'FunctionDeclaration') {
					found.push({ fn: declaration, name: declaration.id.name, docNode: statement });
				} else if (declaration.type === 'VariableDeclaration') {
					for (const declarator of declaration.declarations) {
						const init = declarator.init;
						if (init?.type === 'ArrowFunctionExpression' || init?.type === 'FunctionExpression') {
							found.push({ fn: init, name: declarator.id.name, docNode: statement });
						}
					}
				}
			}
			return found;
		}

		/** Top-level functions that are not exported: `function f` and `const f = () => ...`. */
		function privateFunctions(program) {
			const found = [];
			for (const statement of program.body) {
				if (statement.type === 'FunctionDeclaration' && statement.id) {
					found.push({ fn: statement, name: statement.id.name });
				} else if (statement.type === 'VariableDeclaration') {
					for (const declarator of statement.declarations) {
						const init = declarator.init;
						if (init?.type === 'ArrowFunctionExpression' || init?.type === 'FunctionExpression') {
							found.push({ fn: init, name: declarator.id.name });
						}
					}
				}
			}
			return found;
		}

		/** Functions that take a transaction client first are internal building blocks. */
		function takesClientFirst(fn) {
			const annotation = fn.params[0]?.typeAnnotation?.typeAnnotation;
			return annotation?.type === 'TSTypeReference' && annotation.typeName.name === 'PoolClient';
		}

		/**
		 * Whether the function body calls `<handle>.require(...)` or `.can(...)`, or a function of
		 * this file that is already known to check (`guarded`), anywhere.
		 */
		function checksAccess(fn, guarded) {
			let found = false;
			const visit = (node) => {
				if (found || !node || typeof node.type !== 'string') return;
				const callee = node.type === 'CallExpression' ? node.callee : null;
				const callsHandle =
					callee?.type === 'MemberExpression' &&
					callee.object.type === 'Identifier' &&
					handles.has(callee.object.name) &&
					(callee.property.name === 'require' || callee.property.name === 'can');
				const callsGuarded = callee?.type === 'Identifier' && guarded.has(callee.name);
				if (callsHandle || callsGuarded) {
					found = true;
					return;
				}
				for (const key of Object.keys(node)) {
					if (key === 'parent') continue;
					const child = node[key];
					if (Array.isArray(child)) child.forEach(visit);
					else if (child && typeof child === 'object') visit(child);
				}
			};
			visit(fn.body);
			return found;
		}

		return {
			Program(program) {
				fileReason = publicReason(source.getAllComments(), PUBLIC_FILE_TAG);
				if (fileReason === '') {
					context.report({ node: program, message: '@abac-public-file needs a reason.' });
				}

				for (const statement of program.body) {
					if (statement.type !== 'VariableDeclaration') continue;
					for (const declarator of statement.declarations) {
						if (isAbacResourceCall(declarator.init) && declarator.id.type === 'Identifier') {
							handles.add(declarator.id.name);
						}
					}
				}

				if (fileReason) return;

				// A function that calls a guarded one is guarded too, so repeat until
				// nothing new is found (replaceSurvey -> updateSurvey -> require). Private
				// helpers count, so a check can live in one shared helper.
				const functions = exportedFunctions(program);
				const guarded = new Set();
				let grew = true;
				while (grew) {
					grew = false;
					for (const { fn, name } of [...functions, ...privateFunctions(program)]) {
						if (!guarded.has(name) && checksAccess(fn, guarded)) {
							guarded.add(name);
							grew = true;
						}
					}
				}

				for (const { fn, name, docNode } of functions) {
					if (guarded.has(name) || takesClientFirst(fn)) continue;

					const reason = publicReason(source.getCommentsBefore(docNode));
					if (reason === '') {
						context.report({ node: docNode, message: `@abac-public on ${name} needs a reason.` });
					} else if (reason === null) {
						context.report({
							node: docNode,
							message: `${name} must call an abacResource handle's require() or can(), or say why it is open with @abac-public <reason>.`
						});
					}
				}
			},

			// A file marked open has nothing to check, so a handle in it means the
			// tag is wrong or the check is dead code. Runs after Program set fileReason.
			CallExpression(node) {
				if (fileReason !== null && isAbacResourceCall(node)) {
					context.report({
						node,
						message:
							'This file is marked @abac-public-file but declares an abacResource handle. Remove the tag and guard its functions, or remove the handle.'
					});
				}
			}
		};
	}
};

/** @type {import('eslint').Rule.RuleModule} */
const noCodedRefusal = {
	meta: {
		type: 'problem',
		docs: { description: 'Access is refused by policies.toml, not by a service' },
		schema: []
	},
	create(context) {
		return {
			"CallExpression[callee.name='error'][arguments.0.value=403]"(node) {
				context.report({
					node,
					message:
						'Do not refuse access in code. Write a deny policy in policies.toml, pass the facts it needs to require(), and give it a message.'
				});
			}
		};
	}
};

export default {
	rules: {
		'no-coded-refusal': noCodedRefusal,
		'handle-declaration': handleDeclaration,
		'require-guard': requireGuard
	}
};
