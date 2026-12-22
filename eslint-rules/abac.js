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
 * A function that is open on purpose says so with `@abac-public <reason>` in
 * its doc comment. A module with no org data at all (mail, storage, rendering)
 * says so once, anywhere in the file, with `@abac-public-file <reason>`.
 */

const RESOURCE_TYPE = /^[a-z][a-z0-9_]*$/;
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
	return node?.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'abacResource';
}

const handleDeclaration = {
	meta: {
		type: 'problem',
		docs: { description: 'abacResource handles are top-level consts with a literal, lowercase resource type' },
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
				if (type?.type !== 'Literal' || typeof type.value !== 'string' || !RESOURCE_TYPE.test(type.value)) {
					context.report({
						node,
						message: 'The resource type must be a string literal of lowercase letters, digits and _.'
					});
				}
			}
		};
	}
};

const requireGuard = {
	meta: {
		type: 'problem',
		docs: { description: 'Every exported service function checks access or is marked @abac-public' },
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

		/** Functions that take a transaction client first are internal building blocks. */
		function takesClientFirst(fn) {
			const annotation = fn.params[0]?.typeAnnotation?.typeAnnotation;
			return annotation?.type === 'TSTypeReference' && annotation.typeName.name === 'PoolClient';
		}

		/** Whether the function body calls `<handle>.require(...)` anywhere. */
		function callsRequire(fn) {
			let found = false;
			const visit = (node) => {
				if (found || !node || typeof node.type !== 'string') return;
				if (
					node.type === 'CallExpression' &&
					node.callee.type === 'MemberExpression' &&
					node.callee.object.type === 'Identifier' &&
					handles.has(node.callee.object.name) &&
					node.callee.property.name === 'require'
				) {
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

				for (const { fn, name, docNode } of exportedFunctions(program)) {
					if (takesClientFirst(fn) || callsRequire(fn)) continue;

					const reason = publicReason(source.getCommentsBefore(docNode));
					if (reason === '') {
						context.report({ node: docNode, message: `@abac-public on ${name} needs a reason.` });
					} else if (reason === null) {
						context.report({
							node: docNode,
							message: `${name} must call an abacResource handle's require(), or say why it is open with @abac-public <reason>.`
						});
					}
				}
			}
		};
	}
};

export default {
	rules: {
		'handle-declaration': handleDeclaration,
		'require-guard': requireGuard
	}
};
