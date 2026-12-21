import {
	adminClient,
	usernameClient,
	organizationClient,
	twoFactorClient
} from 'better-auth/client/plugins';
import { passkeyClient } from '@better-auth/passkey/client';
import { createAuthClient } from 'better-auth/svelte'; // make sure to import from better-auth/svelte

export const authClient = createAuthClient({
	plugins: [
		usernameClient(),
		twoFactorClient(),
		organizationClient(),
		adminClient(),
		passkeyClient()
	]
});
