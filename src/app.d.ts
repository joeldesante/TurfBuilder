// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces

/// <reference types="@sveltejs/kit" />
/// <reference types="@vite-pwa/sveltekit" />
/// <reference types="vite-plugin-pwa/client" />

import type { Session, User } from 'better-auth';
import type { PublicSettings } from '$lib/shared/types/system-settings.types';
import type { ClientAnalyticsConfig } from '$lib/shared/types/analytics.types';

declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			session?: Session;
			user?: User;
			/** Null on /setup and /auth routes before settings have been configured. */
			config?: PublicSettings;
			/** Browser analytics setup; null when analytics is off. */
			analytics?: ClientAnalyticsConfig | null;
			organization?: {
				id: string;
				name: string;
				slug: string;
			};
			/** The infra admin's user id while they are signed in as this user. */
			impersonatedBy?: string | null;
			/** Grant and role loads made by access checks during this request. */
			abacMemo?: Map<string, Promise<unknown>>;
		}
		interface PageData {
			config?: PublicSettings;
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
