// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces

/// <reference types="@sveltejs/kit" />
/// <reference types="@vite-pwa/sveltekit" />
/// <reference types="vite-plugin-pwa/client" />

import type { Session, User } from 'better-auth';
import type { AppSettings } from '$lib/server/services/platform/settings';
import type { ClientAnalyticsConfig } from '$lib/shared/types/analytics';

declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			session?: Session;
			user?: User;
			/** Null on /setup and /auth routes before settings have been configured. */
			config?: AppSettings;
			/** Browser analytics setup; null when analytics is off. */
			analytics?: ClientAnalyticsConfig | null;
			organization?: {
				id: string;
				name: string;
				slug: string;
			};
			/** The infra admin's user id while they are signed in as this user. */
			impersonatedBy?: string | null;
		}
		interface PageData {
			config?: AppSettings;
			organization?: {
				id: string;
				name: string;
				slug: string;
			};
		}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
