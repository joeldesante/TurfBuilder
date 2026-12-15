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
