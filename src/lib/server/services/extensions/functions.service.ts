import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { env } from '$env/dynamic/private';
import { logger } from '$lib/server/utils/logger.util';

/**
 * The serverless functions the app can call, and the arguments each takes.
 * Callers use these names, never a platform's package or URL, so the platform
 * can change without touching them.
 */
export interface FunctionArgs {
	'import-contacts': { orgId: string; jobId: string };
}

export type FunctionName = keyof FunctionArgs;

export interface InvokeOptions {
	/** Wait for the function to finish. The default is to start it and return. */
	wait: boolean;
}

export interface FunctionInvocation {
	/** The platform's id for this run, safe to log. */
	activationId: string;
	/** What the function returned. Only set when the call waited. */
	result?: unknown;
}

/**
 * A place serverless functions run. A new platform implements this, is created
 * in `createProvider` (index.ts), and gets a `FUNCTIONS_PROVIDER` value.
 */
export interface FunctionProvider {
	invoke(name: FunctionName, args: unknown, options: InvokeOptions): Promise<FunctionInvocation>;
}

export class FunctionsNotConfiguredError extends Error {
	constructor() {
		super('Serverless functions are not configured. Set FUNCTIONS_API_URL and FUNCTIONS_API_KEY.');
		this.name = 'FunctionsNotConfiguredError';
	}
}

/** The message is safe to log. It never holds arguments or anything the function returned. */
export class FunctionInvokeError extends Error {
	constructor(
		message: string,
		readonly status?: number
	) {
		super(message);
		this.name = 'FunctionInvokeError';
	}
}

/** The DigitalOcean package each function is deployed in (functions/project.yml). */
const PACKAGES: Record<FunctionName, string> = {
	'import-contacts': 'imports'
};

const START_TIMEOUT_MS = 10_000;
const WAIT_TIMEOUT_MS = 60_000;

export interface DigitalOceanConfig {
	/** Base URL of the invoke API: the namespace's host, or the local dev server. */
	apiUrl: string;
	namespace: string;
	/** The namespace key, `user:secret`. */
	apiKey: string;
	fetch?: typeof fetch;
}

/**
 * Calls DigitalOcean Functions through its invoke API. The local dev server in
 * `functions/dev-server.js` has the same API, so it works with this provider too.
 */
export function createDigitalOceanProvider(config: DigitalOceanConfig): FunctionProvider {
	const base = config.apiUrl.replace(/\/+$/, '');
	const authorization = `Basic ${Buffer.from(config.apiKey).toString('base64')}`;

	return {
		async invoke(name, args, { wait }): Promise<FunctionInvocation> {
			const url = `${base}/api/v1/namespaces/${encodeURIComponent(config.namespace)}/actions/${PACKAGES[name]}/${name}?blocking=${wait}`;

			let res: Response;
			try {
				res = await (config.fetch ?? fetch)(url, {
					method: 'POST',
					headers: { authorization, 'content-type': 'application/json' },
					body: JSON.stringify(args),
					signal: AbortSignal.timeout(wait ? WAIT_TIMEOUT_MS : START_TIMEOUT_MS)
				});
			} catch {
				throw new FunctionInvokeError('The function platform could not be reached');
			}

			// A blocking call that outlasts the platform's wait also answers 202, with only the id.
			if (res.status !== 200 && res.status !== 202) {
				throw new FunctionInvokeError('The function platform refused the call', res.status);
			}

			const body = (await res.json().catch(() => null)) as {
				activationId?: unknown;
				response?: { success?: boolean; result?: unknown };
			} | null;
			if (typeof body?.activationId !== 'string') {
				throw new FunctionInvokeError(
					'The function platform sent an unexpected answer',
					res.status
				);
			}

			if (wait && body.response) {
				if (!body.response.success) {
					throw new FunctionInvokeError('The function failed', res.status);
				}
				return { activationId: body.activationId, result: body.response.result };
			}
			return { activationId: body.activationId };
		}
	};
}

/** Where Kubernetes mounts the pod's service account, in every pod. */
const SERVICE_ACCOUNT_DIR = '/var/run/secrets/kubernetes.io/serviceaccount';

/** How each function runs as a Kubernetes Job: the job name's prefix, and the argument that makes it unique. */
const JOBS: Record<FunctionName, { prefix: string; idArg: string }> = {
	'import-contacts': { prefix: 'import', idArg: 'jobId' }
};

export interface KubernetesConfig {
	/** Base URL of the Kubernetes API, e.g. https://10.245.0.1:443. */
	apiUrl: string;
	/** The namespace the Jobs are created in. */
	namespace: string;
	/** Container image the Jobs run. It holds the function's code and a `run-job.js` entrypoint. */
	image: string;
	/** The Secret holding DATABASE_URL, SPACES_ACCESS_KEY_ID and SPACES_SECRET_ACCESS_KEY. */
	secretName: string;
	/** The deployment environment, put on the Job as a label. */
	environment?: string;
	/** The service account token. Read on every call, because Kubernetes rotates it. */
	token: () => Promise<string>;
	/** Extra environment for the Job (settings the app keeps in its database). */
	extraEnv?: () => Promise<Record<string, string>>;
	fetch?: typeof fetch;
}

/** ORG_ID for orgId, JOB_ID for jobId: the argument names as environment variables. */
function envName(key: string): string {
	return key.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase();
}

/** The Job that runs one call of a function. Arguments become environment variables. */
export function buildJob(
	name: FunctionName,
	args: Record<string, unknown>,
	config: Pick<KubernetesConfig, 'namespace' | 'image' | 'secretName' | 'environment'>,
	extraEnv: Record<string, string> = {}
) {
	const { prefix, idArg } = JOBS[name];
	const id = String(args[idArg] ?? '').toLowerCase();
	// A Job name is a DNS label: lowercase letters, digits and dashes, at most 63 characters.
	if (!/^[a-z0-9][a-z0-9-]{0,35}$/.test(id)) {
		throw new FunctionInvokeError('The function arguments cannot name a job');
	}
	// Unique per call, so a retry within the Job's retention is a new run, not a 409. The
	// function itself refuses to run one import twice at once.
	const jobName = `${prefix}-${id}-${Date.now().toString(36)}`;
	const secretEnv = (key: string) => ({
		name: key,
		valueFrom: { secretKeyRef: { name: config.secretName, key } }
	});

	return {
		apiVersion: 'batch/v1',
		kind: 'Job',
		metadata: {
			name: jobName,
			namespace: config.namespace,
			labels: {
				app: 'turfbuilder-import',
				function: name,
				...(config.environment ? { env: config.environment } : {})
			}
		},
		spec: {
			// The function resumes a failed or stalled job itself, so Kubernetes does not retry.
			backoffLimit: 0,
			activeDeadlineSeconds: 900,
			ttlSecondsAfterFinished: 3600,
			template: {
				metadata: { labels: { app: 'turfbuilder-import', function: name } },
				spec: {
					restartPolicy: 'Never',
					containers: [
						{
							name: 'import',
							image: config.image,
							imagePullPolicy: 'Always',
							env: [
								...Object.entries(args).map(([key, value]) => ({
									name: envName(key),
									value: String(value)
								})),
								...Object.entries(extraEnv).map(([key, value]) => ({ name: key, value })),
								secretEnv('DATABASE_URL'),
								secretEnv('SPACES_ACCESS_KEY_ID'),
								secretEnv('SPACES_SECRET_ACCESS_KEY')
							],
							resources: {
								requests: { memory: '128Mi', cpu: '50m' },
								limits: { memory: '512Mi' }
							},
							// A numeric user: Kubernetes cannot verify a named one (`node`) is not root. 1000 is `node`.
							securityContext: {
								allowPrivilegeEscalation: false,
								runAsNonRoot: true,
								runAsUser: 1000
							},
							volumeMounts: [{ name: 'db-ca', mountPath: '/etc/ssl/db-ca', readOnly: true }]
						}
					],
					volumes: [{ name: 'db-ca', secret: { secretName: 'turfbuilder-db-ca' } }]
				}
			}
		}
	};
}

/**
 * Runs functions as Kubernetes Jobs in the cluster the app runs in. The pod reaches the
 * database over the cluster's own trusted connection, which a hosted function cannot.
 * Creating the Job is the whole call: the run reports its progress in the database.
 */
export function createKubernetesProvider(config: KubernetesConfig): FunctionProvider {
	const base = config.apiUrl.replace(/\/+$/, '');

	return {
		async invoke(name, args, { wait }): Promise<FunctionInvocation> {
			if (wait) throw new FunctionInvokeError('Kubernetes jobs cannot be waited for');

			const job = buildJob(
				name,
				(args ?? {}) as Record<string, unknown>,
				config,
				await config.extraEnv?.()
			);
			const jobName = job.metadata.name;

			let res: Response;
			try {
				res = await (config.fetch ?? fetch)(
					`${base}/apis/batch/v1/namespaces/${encodeURIComponent(config.namespace)}/jobs`,
					{
						method: 'POST',
						headers: {
							authorization: `Bearer ${await config.token()}`,
							'content-type': 'application/json'
						},
						body: JSON.stringify(job),
						signal: AbortSignal.timeout(START_TIMEOUT_MS)
					}
				);
			} catch {
				throw new FunctionInvokeError('The cluster could not be reached');
			}

			// 409 is a name clash in the same millisecond: a double call, and one run is what we want.
			if (res.status !== 201 && res.status !== 409) {
				throw new FunctionInvokeError('The cluster refused the job', res.status);
			}
			return { activationId: jobName };
		}
	};
}

/**
 * Serverless functions, behind one interface so the platform is a setting and not
 * a dependency. Services call `invokeFunction`; nothing else knows which platform
 * runs the code. Credentials come from the environment, never the database.
 *
 *   FUNCTIONS_PROVIDER   `digitalocean` (default, also the local dev server), or `kubernetes`.
 *   FUNCTIONS_API_URL    Base URL of the invoke API, e.g. http://localhost:3233
 *   FUNCTIONS_NAMESPACE  DigitalOcean namespace id. Defaults to `_`.
 *   FUNCTIONS_API_KEY    The namespace access key (`id:secret`), or FUNCTIONS_LOCAL_KEY in dev.
 *
 * The `kubernetes` provider needs no URL or key (the pod's service account is used) but:
 *   IMPORT_JOB_IMAGE      The image the Jobs run (the `import-worker` Dockerfile stage).
 *   IMPORT_JOB_SECRET     The Secret holding DATABASE_URL and the SPACES_ACCESS_KEY_* pair.
 *   IMPORT_JOB_NAMESPACE  Where Jobs are created. Defaults to the pod's own namespace.
 *   NODE_EXTRA_CA_CERTS   Set to the service account's ca.crt, so fetch trusts the cluster API.
 *
 * Callers pass ids only. Arguments are never logged.
 */

let cached: { key: string; provider: FunctionProvider } | undefined;

function kubernetesProvider(): FunctionProvider {
	const image = env.IMPORT_JOB_IMAGE;
	const secretName = env.IMPORT_JOB_SECRET;
	const host = env.KUBERNETES_SERVICE_HOST;
	if (!image || !secretName || !host) throw new FunctionsNotConfiguredError();

	let namespace = env.IMPORT_JOB_NAMESPACE;
	if (!namespace) {
		try {
			namespace = readFileSync(`${SERVICE_ACCOUNT_DIR}/namespace`, 'utf8').trim();
		} catch {
			throw new FunctionsNotConfiguredError();
		}
	}

	const key = ['kubernetes', host, namespace, image, secretName, env.APP_ENV].join('|');
	if (cached?.key === key) return cached.provider;

	const provider = createKubernetesProvider({
		apiUrl: `https://${host.includes(':') ? `[${host}]` : host}:${env.KUBERNETES_SERVICE_PORT || 443}`,
		namespace,
		image,
		secretName,
		environment: env.APP_ENV,
		token: () => readFile(`${SERVICE_ACCOUNT_DIR}/token`, 'utf8').then((t) => t.trim()),
		extraEnv: async () => {
			// Storage settings live in the database, so the Job is told them at the moment it is made.
			const { loadSpacesSettings } = await import('$lib/server/services/platform/storage.service');
			const spaces = await loadSpacesSettings();
			return {
				SPACES_ENDPOINT: spaces.endpoint,
				SPACES_REGION: spaces.region,
				SPACES_BUCKET: spaces.bucket,
				...(env.IMPORT_BATCH_SIZE ? { IMPORT_BATCH_SIZE: env.IMPORT_BATCH_SIZE } : {}),
				...(env.IMPORT_PACE_RATIO ? { IMPORT_PACE_RATIO: env.IMPORT_PACE_RATIO } : {})
			};
		}
	});
	cached = { key, provider };
	return provider;
}

function createProvider(): FunctionProvider {
	const kind = env.FUNCTIONS_PROVIDER || 'digitalocean';
	if (kind === 'kubernetes') return kubernetesProvider();

	const apiUrl = env.FUNCTIONS_API_URL;
	const apiKey = env.FUNCTIONS_API_KEY;
	if (!apiUrl || !apiKey) throw new FunctionsNotConfiguredError();
	const namespace = env.FUNCTIONS_NAMESPACE || '_';

	const key = [kind, apiUrl, namespace, apiKey].join('|');
	if (cached?.key === key) return cached.provider;

	if (kind !== 'digitalocean') throw new FunctionsNotConfiguredError();
	const provider = createDigitalOceanProvider({ apiUrl, namespace, apiKey });
	cached = { key, provider };
	return provider;
}

/**
 * Runs a function. By default it starts the run and returns; pass `wait: true` to
 * wait for the result. Throws `FunctionsNotConfiguredError` or `FunctionInvokeError`.
 */
export async function invokeFunction<N extends FunctionName>(
	name: N,
	args: FunctionArgs[N],
	options: { wait?: boolean } = {}
): Promise<FunctionInvocation> {
	const provider = createProvider();
	const started = Date.now();
	try {
		const invocation = await provider.invoke(name, args, { wait: options.wait ?? false });
		logger.info(
			{ function: name, activationId: invocation.activationId, durationMs: Date.now() - started },
			'Serverless function invoked'
		);
		return invocation;
	} catch (err) {
		logger.error({ err, function: name }, 'Serverless function could not be invoked');
		throw err;
	}
}
