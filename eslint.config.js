// For more info, see https://github.com/storybookjs/eslint-plugin-storybook#configuration-flat-config-format
import storybook from 'eslint-plugin-storybook';

import { fileURLToPath } from 'node:url';
import { includeIgnoreFile } from '@eslint/compat';
import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';
import svelteConfig from './svelte.config.js';

const gitignorePath = fileURLToPath(new URL('./.gitignore', import.meta.url));

const MODULE_VARIABLES_AT_TOP = {
	selector:
		'Program > :matches(FunctionDeclaration, ClassDeclaration, ExpressionStatement, ExportNamedDeclaration[declaration.type=/^(FunctionDeclaration|ClassDeclaration)$/], ExportDefaultDeclaration) ~ :matches(VariableDeclaration, ExportNamedDeclaration[declaration.type="VariableDeclaration"])',
	message:
		'Declare module-level variables at the top of the file, before any function, class or statement.'
};

export default defineConfig(
	includeIgnoreFile(gitignorePath),
	{ ignores: ['tools/**', 'functions/**'] },
	js.configs.recommended,
	...ts.configs.recommended,
	...svelte.configs.recommended,
	{
		languageOptions: {
			globals: { ...globals.browser, ...globals.node }
		},
		rules: {
			// typescript-eslint strongly recommend that you do not use the no-undef lint rule on TypeScript projects.
			// see: https://typescript-eslint.io/troubleshooting/faqs/eslint/#i-get-errors-from-the-no-undef-rule-about-global-variables-not-being-defined-even-though-there-are-no-typescript-errors
			'no-undef': 'off'
		}
	},
	{
		// Only services touch the database. Routes, hooks, plugins, pages and
		// browser code call a service in $lib/server/services, which checks
		// access, opens the transaction and hides the tables, so storage can
		// change without touching callers. contacts and addresses are internal
		// building blocks for other services and take a client, so they are off
		// limits here too.
		files: [
			'src/routes/**',
			'src/hooks.server.ts',
			'src/plugins/**',
			'src/stories/**',
			'src/lib/client/**'
		],
		ignores: ['**/*.spec.ts'],
		rules: {
			'no-restricted-imports': [
				'error',
				{
					paths: [{ name: 'pg', message: 'Call a service in $lib/server/services instead.' }],
					patterns: [
						{
							group: [
								'$lib/server/services/platform/database',
								'$lib/server/services/platform/database.*',
								'$lib/server/services/contacts/contacts.service*',
								'$lib/server/services/contacts/addresses.service*'
							],
							message:
								'Only services touch the database. Call a service in $lib/server/services instead.'
						}
					]
				}
			]
		}
	},
	{
		// Module-level variables go at the top of the file, right after the
		// imports, before any function, class or statement. Types go in
		// $lib/server/types, never in a service (see the next block).
		files: ['src/**/*.ts', 'src/**/*.js'],
		rules: {
			'no-restricted-syntax': ['error', MODULE_VARIABLES_AT_TOP]
		}
	},
	{
		// Services hold logic only. Interfaces and type aliases live in
		// src/lib/server/types (or $lib/shared/types when browsers use them).
		files: ['src/lib/server/services/**/*.ts'],
		rules: {
			'no-restricted-syntax': [
				'error',
				MODULE_VARIABLES_AT_TOP,
				{
					selector: 'TSInterfaceDeclaration, TSTypeAliasDeclaration',
					message:
						'Declare types in src/lib/server/types (or $lib/shared/types), not in a service.'
				}
			]
		}
	},
	{
		files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
		languageOptions: {
			parserOptions: {
				projectService: true,
				extraFileExtensions: ['.svelte'],
				parser: ts.parser,
				svelteConfig
			}
		}
	}
);
