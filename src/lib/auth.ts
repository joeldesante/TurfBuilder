import { betterAuth } from 'better-auth';
import { env } from '$env/dynamic/private';
import { sendEmail } from '$lib/server/mail';
import { twoFactor, username } from 'better-auth/plugins';
import { sveltekitCookies } from 'better-auth/svelte-kit';
import { getRequestEvent } from '$app/server';
import { organization } from 'better-auth/plugins';
import { admin } from 'better-auth/plugins';
import { ac, userRole } from '$lib/permissions';
import { POOL, AUTH_POOL, withOrgTransaction } from '$lib/server/database';
import { recordEvent, touchActiveDay } from '$lib/server/services/activity.service';
import { infraImpersonation } from '$lib/server/infra-impersonation-plugin';
import { organizationStatusGuard } from '$lib/server/organization-status-guard';
import { logger } from '$lib/server/logger';
import { passkeyForHosts } from '$lib/server/utils/passkey';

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
		const result = await POOL.query<{ value: string }>(
			`SELECT value FROM system_setting WHERE key = 'base_url'`
		);
		const raw = result.rows[0]?.value ?? env.BETTER_AUTH_URL ?? 'http://localhost:5173';
		baseURLs = raw.split('\n').map((s) => s.trim()).filter(Boolean);
	} catch {
		baseURLs = [env.BETTER_AUTH_URL ?? 'http://localhost:5173'];
	}

	let applicationName = 'TurfBuilder';
	try {
		const result = await POOL.query<{ value: string }>(
			`SELECT value FROM system_setting WHERE key = 'application_name'`
		);
		applicationName = result.rows[0]?.value?.trim() || applicationName;
	} catch {
		// Before the settings table exists the default name is used.
	}

	const baseURL = (baseURLs.length === 1
		? baseURLs[0]
		: {
			allowedHosts: baseURLs.map((u) => new URL(u).host),
			protocol: 'https',
			fallback: baseURLs[0]
		}) as string;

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
						const orgId = (session as { activeOrganizationId?: string | null }).activeOrganizationId;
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
						try {
							await withOrgTransaction(organization.id, async (client) => {
							async function insertPerms(roleId: string, keys: string[]) {
								if (keys.length === 0) return;
								await client.query(
									`INSERT INTO permission_role_entry (role_id, registered_permission_id, value)
									 SELECT $1, id, true FROM registered_permission WHERE key = ANY($2::text[])`,
									[roleId, keys]
								);
							}

							// 1. Administrator — all org permissions
							const { rows: [{ id: adminId }] } = await client.query(
								`INSERT INTO permission_role (name, weight, scope, organization_id, is_default)
								 VALUES ('Administrator', 0, 'organization', $1, false) RETURNING id`,
								[organization.id]
							);
							const { rows: allOrgPerms } = await client.query(
								`SELECT key FROM registered_permission WHERE scope = 'organization'`
							);
							await insertPerms(adminId, allOrgPerms.map((r: { key: string }) => r.key));

							// 2. Organizer — cuts turfs, manages surveys, onboards members
							const { rows: [{ id: organizerId }] } = await client.query(
								`INSERT INTO permission_role (name, weight, scope, organization_id, is_default)
								 VALUES ('Organizer', 100, 'organization', $1, false) RETURNING id`,
								[organization.id]
							);
							await insertPerms(organizerId, [
								'system.access',
								'canvass.use',
								'turf.read', 'turf.create', 'turf.update', 'turf.delete',
								'survey.read', 'survey.create', 'survey.update', 'survey.delete',
								'response.read', 'response.delete',
								'member.read', 'member.update', 'member.delete'
							]);

							// 3. Analyst — read-only access to data and reports
							const { rows: [{ id: analystId }] } = await client.query(
								`INSERT INTO permission_role (name, weight, scope, organization_id, is_default)
								 VALUES ('Analyst', 200, 'organization', $1, false) RETURNING id`,
								[organization.id]
							);
							await insertPerms(analystId, ['system.access', 'turf.read', 'survey.read', 'response.read']);

							// 4. Everyone — default role, auto-assigned to all new members
							const { rows: [{ id: everyoneId }] } = await client.query(
								`INSERT INTO permission_role (name, weight, scope, organization_id, is_default)
								 VALUES ('Everyone', 999, 'organization', $1, true) RETURNING id`,
								[organization.id]
							);
							await insertPerms(everyoneId, ['canvass.use']);

							// Assign org creator to Administrator and Everyone
							await client.query(
								`INSERT INTO user_role_membership (user_id, member_id, role_id) VALUES ($1, $2, $3)`,
								[member.userId, member.id, adminId]
							);
							await client.query(
								`INSERT INTO user_role_membership (user_id, member_id, role_id) VALUES ($1, $2, $3)`,
								[member.userId, member.id, everyoneId]
							);
						});
						} catch (err) {
							logger.error({ err, organizationId: organization.id }, '[afterCreateOrganization] error');
							throw err;
						}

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
				ac,
				roles: {
					user: userRole
				},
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
