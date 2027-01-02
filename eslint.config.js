// For more info, see https://github.com/storybookjs/eslint-plugin-storybook#configuration-flat-config-format
import checkFile from 'eslint-plugin-check-file';
import abac from './eslint-rules/abac.js';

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
								'$lib/server/services/platform/database.service',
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
					message: 'Declare types in src/lib/server/types (or $lib/shared/types), not in a service.'
				}
			]
		}
	},
	{
		// Every service function checks access through an abacResource handle or
		// says why it is open (eslint-rules/abac.js).
		files: ['src/lib/server/services/**/*.service.ts'],
		plugins: { abac },
		rules: {
			'abac/handle-declaration': 'error',
			'abac/require-guard': 'error'
		}
	},
	{
		// Access rules live in policies.toml, so nothing else answers 403. The
		// engine itself turns a policy's refusal into one.
		files: ['src/lib/server/**/*.ts', 'src/routes/**/*.ts'],
		ignores: ['**/*.spec.ts', 'src/lib/server/services/access/abac.service.ts'],
		plugins: { abac },
		rules: { 'abac/no-coded-refusal': 'error' }
	},
	{
		// File names say what a file is. Every .ts file in these folders (at any
		// depth) ends in the suffix for its folder, optionally followed by
		// .spec: cache.service.ts, cache.service.spec.ts.
		files: [
			'src/lib/server/services/**/*.ts',
			'src/lib/server/types/**/*.ts',
			'src/lib/server/utils/**/*.ts',
			'src/lib/shared/types/**/*.ts',
			'src/lib/shared/registries/**/*.ts',
			'src/lib/shared/utils/**/*.ts',
			'src/lib/shared/schemas/**/*.ts',
			'src/lib/schemas/**/*.ts'
		],
		plugins: { 'check-file': checkFile },
		rules: {
			'check-file/filename-naming-convention': [
				'error',
				{
					'src/lib/server/services/**/*.ts': '*.service?(.spec)',
					'src/lib/server/types/**/*.ts': '*.types?(.spec)',
					'src/lib/server/utils/**/*.ts': '*.util?(.spec)',
					'src/lib/shared/types/**/*.ts': '*.types?(.spec)',
					'src/lib/shared/registries/**/*.ts': '*.registry?(.spec)',
					'src/lib/shared/utils/**/*.ts': '*.util?(.spec)',
					'src/lib/shared/schemas/**/*.ts': '*.schema?(.spec)',
					'src/lib/schemas/**/*.ts': '*.schema?(.spec)'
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
