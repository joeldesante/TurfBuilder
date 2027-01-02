/**
 * The serverless functions the app can call, and the arguments each takes.
 * Callers use these names, never a platform's package or URL, so the platform
 * can change without touching them.
 */
export interface FunctionArgs {
	'import-contacts': { orgId: string; jobId: string };
	'export-contacts': { orgId: string; exportId: string };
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

export interface DigitalOceanConfig {
	/** Base URL of the invoke API: the namespace's host, or the local dev server. */
	apiUrl: string;
	namespace: string;
	/** The namespace key, `user:secret`. */
	apiKey: string;
	fetch?: typeof fetch;
}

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
