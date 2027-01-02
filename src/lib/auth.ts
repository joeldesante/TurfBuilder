import { betterAuth } from 'better-auth';
import { env } from '$env/dynamic/private';
import { sendEmail } from '$lib/server/services/platform/mail.service';
import { twoFactor, username } from 'better-auth/plugins';
import { sveltekitCookies } from 'better-auth/svelte-kit';
import { getRequestEvent } from '$app/server';
import { organization } from 'better-auth/plugins';
import { admin } from 'better-auth/plugins';
import { AUTH_POOL } from '$lib/server/services/platform/database.service';
import { getSetting } from '$lib/server/services/platform/system-settings.service';
import { recordEvent, touchActiveDay } from '$lib/server/services/platform/activity.service';
import { infraImpersonation } from '$lib/server/services/access/infra-impersonation-plugin.service';
import { organizationStatusGuard } from '$lib/server/services/access/organization-status-guard.service';
import { passkeyForHosts } from '$lib/server/utils/passkey.util';
import { checkSignUpName } from '$lib/server/utils/sign-up-name.util';

// Derived from buildAuth's own inferred return type rather than
// `ReturnType<typeof betterAuth>`, which loses the plugins (organization,
// admin, etc.) actually passed at the call site below and falls back to
// betterAuth's unplugged base API surface.
type AuthInstance = Awaited<ReturnType<typeof buildAuth>>;

let _instance: AuthInstance | null = null;
let _initPromise: Promise<AuthInstance> | null = null;

async function buildAuth() {
	// Read base_url from DB on first init; fall back to env during setup phase
	// when the system_setting table doesn't exist yet.
	let baseURLs: string[];
	try {
		const raw = (await getSetting('base_url')) ?? env.BETTER_AUTH_URL ?? 'http://localhost:5173';
		baseURLs = raw
			.split('\n')
			.map((s) => s.trim())
			.filter(Boolean);
	} catch {
		baseURLs = [env.BETTER_AUTH_URL ?? 'http://localhost:5173'];
	}

	let applicationName = 'TurfBuilder';
	try {
		applicationName = (await getSetting('application_name'))?.trim() || applicationName;
	} catch {
		// Before the settings table exists the default name is used.
	}

	const baseURL = (
		baseURLs.length === 1
			? baseURLs[0]
			: {
					allowedHosts: baseURLs.map((u) => new URL(u).host),
					protocol: 'https',
					fallback: baseURLs[0]
				}
	) as string;

	const instance = betterAuth({
		baseURL,
		database: AUTH_POOL,
		emailAndPassword: {
			enabled: true,
			sendResetPassword: async ({ user, url }) => {
				await sendEmail(user.email, 'auth.reset_password', {
					username: user.name,
					reset_url: url
				});
			},
			onPasswordReset: async ({ user }) => {
				await recordEvent('user.password_reset', { userId: user.id });
			}
		},
		databaseHooks: {
			user: {
				create: {
					before: async (user) => checkSignUpName(user.name),
					after: async (user) => {
						await recordEvent('user.signed_up', {
							userId: user.id,
							sourceKey: `user.signed_up:${user.id}`
						});
					}
				}
			},
			session: {
				create: {
					after: async (session) => {
						// An admin signing in as someone is not that person signing in.
						if ((session as { impersonatedBy?: string | null }).impersonatedBy) return;
						const orgId = (session as { activeOrganizationId?: string | null })
							.activeOrganizationId;
						await recordEvent('user.signed_in', {
							userId: session.userId,
							orgId: orgId ?? null,
							sourceKey: `session:${session.id}`
						});
						touchActiveDay(session.userId);
					}
				}
			}
		},
		emailVerification: {
			sendOnSignUp: true,
			sendVerificationEmail: async ({ user, url }) => {
				await sendEmail(user.email, 'auth.verify_email', {
					username: user.name,
					verification_url: url
				});
			}
		},
		user: {
			// For placeholder accounts only (see utils/change-email-guard.ts): the
			// verification link goes to the new address.
			changeEmail: { enabled: true },
			fields: {
				emailVerified: 'email_verified',
				createdAt: 'created_at',
				updatedAt: 'updated_at'
			}
		},
		session: {
			fields: {
				userId: 'user_id',
				ipAddress: 'ip_address',
				userAgent: 'user_agent',
				expiresAt: 'expires_at',
				createdAt: 'created_at',
				updatedAt: 'updated_at'
			}
		},
		account: {
			fields: {
				userId: 'user_id',
				accountId: 'account_id',
				providerId: 'provider_id',
				accessToken: 'access_token',
				refreshToken: 'refresh_token',
				accessTokenExpiresAt: 'access_token_expires_at',
				refreshTokenExpiresAt: 'refresh_token_expires_at',
				idToken: 'id_token',
				createdAt: 'created_at',
				updatedAt: 'updated_at'
			}
		},
		verification: {
			fields: {
				expiresAt: 'expires_at',
				createdAt: 'created_at',
				updatedAt: 'updated_at'
			}
		},

		plugins: [
			sveltekitCookies(getRequestEvent),
			username({
				schema: {
					user: {
						fields: {
							displayUsername: 'display_username'
						}
					}
				}
			}),
			twoFactor({
				schema: {
					twoFactor: {
						modelName: 'two_factor',
						fields: {
							userId: 'user_id',
							backupCodes: 'backup_codes',
							failedVerificationCount: 'failed_verification_count',
							lockedUntil: 'locked_until'
						}
					},
					user: {
						fields: {
							twoFactorEnabled: 'two_factor_enabled'
						}
					}
				}
			}),
			// A passkey is tied to the host it was created on, so each base URL is its own relying party.
			passkeyForHosts(baseURLs, {
				rpName: applicationName,
				schema: {
					passkey: {
						fields: {
							publicKey: 'public_key',
							userId: 'user_id',
							credentialID: 'credential_id',
							deviceType: 'device_type',
							backedUp: 'backed_up',
							createdAt: 'created_at'
						}
					}
				}
			}),
			organization({
				organizationHooks: {
					afterCreateOrganization: async ({ organization, member }) => {
						await recordEvent('org.created', {
							userId: member.userId,
							orgId: organization.id,
							sourceKey: `org.created:${organization.id}`
						});
						await recordEvent('member.joined', {
							userId: member.userId,
							orgId: organization.id,
							sourceKey: `member.joined:${member.id}`
						});
					},
					afterAddMember: async ({ member, organization }) => {
						await recordEvent('member.joined', {
							userId: member.userId,
							orgId: organization.id,
							sourceKey: `member.joined:${member.id}`
						});
					},
					afterAcceptInvitation: async ({ member, organization }) => {
						await recordEvent('member.joined', {
							userId: member.userId,
							orgId: organization.id,
							sourceKey: `member.joined:${member.id}`
						});
					},
					afterRemoveMember: async ({ member, organization }) => {
						await recordEvent('member.left', { userId: member.userId, orgId: organization.id });
					}
				},
				schema: {
					organization: {
						fields: {
							createdAt: 'created_at'
						},
						// Set by the infra panel; the org picker hides deleted orgs.
						additionalFields: {
							deletedAt: { type: 'date', fieldName: 'deleted_at', required: false, input: false }
						}
					},
					member: {
						fields: {
							userId: 'user_id',
							organizationId: 'organization_id',
							createdAt: 'created_at'
						}
					},
					invitation: {
						fields: {
							inviterId: 'inviter_id',
							organizationId: 'organization_id',
							createdAt: 'created_at',
							expiresAt: 'expires_at'
						}
					},
					session: {
						fields: {
							activeOrganizationId: 'active_organization_id',
							activeTeamId: 'active_team_id'
						}
					}
				}
			}),
			admin({
				defaultRole: 'user',
				adminRoles: [],
				schema: {
					user: {
						fields: {
							banReason: 'ban_reason',
							banExpires: 'ban_expires',
							impersonatedBy: 'impersonated_by'
						}
					},
					session: {
						fields: {
							impersonatedBy: 'impersonated_by'
						}
					}
				}
			}),
			infraImpersonation()
		],

		// Suspended and deleted organizations are closed to better-auth's organization
		// endpoints too, and only placeholder accounts may change their email.
		hooks: { before: organizationStatusGuard },

		// Endpoints the browser does not call are closed over HTTP; server code
		// still reaches them through auth.api, which this does not affect. Open:
		// sign in, sign up, sign out, two-factor, password reset, and email
		// verification and change. Check a better-auth upgrade for new endpoints.
		disabledPaths: [
			'/account-info',
			'/admin/ban-user',
			'/admin/create-user',
			'/admin/get-user',
			'/admin/has-permission',
			'/admin/impersonate-user',
			'/admin/list-user-sessions',
			'/admin/list-users',
			'/admin/remove-user',
			'/admin/revoke-user-session',
			'/admin/revoke-user-sessions',
			'/admin/set-role',
			'/admin/set-user-password',
			'/admin/stop-impersonating',
			'/admin/unban-user',
			'/admin/update-user',
			'/change-password',
			'/delete-user',
			'/delete-user/callback',
			'/get-access-token',
			'/get-session',
			'/infra/impersonate-user',
			'/is-username-available',
			'/link-social',
			'/list-accounts',
			'/list-sessions',
			'/organization/accept-invitation',
			'/organization/cancel-invitation',
			'/organization/check-slug',
			'/organization/create',
			'/organization/delete',
			'/organization/get-active-member',
			'/organization/get-active-member-role',
			'/organization/get-full-organization',
			'/organization/get-invitation',
			'/organization/get-organization',
			'/organization/has-permission',
			'/organization/invite-member',
			'/organization/leave',
			'/organization/list',
			'/organization/list-invitations',
			'/organization/list-members',
			'/organization/list-user-invitations',
			'/organization/reject-invitation',
			'/organization/remove-member',
			'/organization/set-active',
			'/organization/update',
			'/organization/update-member-role',
			'/passkey/delete-passkey',
			'/passkey/generate-authenticate-options',
			'/passkey/generate-register-options',
			'/passkey/list-user-passkeys',
			'/passkey/update-passkey',
			'/passkey/verify-authentication',
			'/passkey/verify-registration',
			'/refresh-token',
			'/revoke-other-sessions',
			'/revoke-session',
			'/revoke-sessions',
			'/sign-in/social',
			'/two-factor/disable',
			'/two-factor/generate-backup-codes',
			'/two-factor/get-totp-uri',
			'/two-factor/send-otp',
			'/two-factor/verify-otp',
			'/unlink-account',
			'/update-session',
			'/update-user',
			'/verify-password'
		],

		trustedOrigins: baseURLs,

		advanced: {
			database: {
				generateId: false
			}
		}
	});

	_instance = instance;
	return instance;
}

export function getAuth(): Promise<AuthInstance> {
	if (_instance) return Promise.resolve(_instance);
	if (!_initPromise) _initPromise = buildAuth();
	return _initPromise;
}

/** Reset the cached instance — call after base_url changes so the next request re-initialises. */
export function resetAuth(): void {
	_instance = null;
	_initPromise = null;
}
