import { describe, it, expect, vi, beforeEach } from 'vitest';

const { env } = vi.hoisted(() => ({ env: {} as Record<string, string | undefined> }));
const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const JOB_ID = '79f863fe-c99e-4102-b210-01db3c779976';

const k8s = {
	namespace: 'turfbuilder',
	image: 'ghcr.io/example/turfbuilder-import:staging',
	secretName: 'turfbuilder-secrets-staging',
	environment: 'staging'
};
vi.mock('$env/dynamic/private', () => ({ env }));

import {
	buildJob,
	createDigitalOceanProvider,
	createKubernetesProvider,
	invokeFunction,
	FunctionInvokeError,
	FunctionsNotConfiguredError
} from '$lib/server/services/extensions/functions.service';

function provider(response: Response | Error) {
	const fetchMock = vi.fn(async () => {
		if (response instanceof Error) throw response;
		return response;
	});
	return {
		fetchMock,
		provider: createDigitalOceanProvider({
			apiUrl: 'https://faas.example/',
			namespace: 'fn-ns',
			apiKey: 'user:secret',
			fetch: fetchMock as unknown as typeof fetch
		})
	};
}

describe('createDigitalOceanProvider', () => {
	it('starts a run without waiting, with the key and the args', async () => {
		const { provider: p, fetchMock } = provider(json({ activationId: 'abc' }, 202));

		const result = await p.invoke('import-contacts', { orgId: 'o', jobId: 'j' }, { wait: false });

		expect(result).toEqual({ activationId: 'abc' });
		const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
		expect(url).toBe(
			'https://faas.example/api/v1/namespaces/fn-ns/actions/imports/import-contacts?blocking=false'
		);
		expect(init.method).toBe('POST');
		expect(init.body).toBe('{"orgId":"o","jobId":"j"}');
		expect((init.headers as Record<string, string>).authorization).toBe(
			`Basic ${Buffer.from('user:secret').toString('base64')}`
		);
	});

	it('returns what the function returned when it waits', async () => {
		const { provider: p } = provider(
			json({
				activationId: 'abc',
				response: { success: true, result: { body: { rowsProcessed: 3 } } }
			})
		);

		const result = await p.invoke('import-contacts', {}, { wait: true });

		expect(result).toEqual({ activationId: 'abc', result: { body: { rowsProcessed: 3 } } });
	});

	it('throws when a waited run failed', async () => {
		const { provider: p } = provider(
			json({ activationId: 'abc', response: { success: false, result: { error: 'x' } } })
		);

		await expect(p.invoke('import-contacts', {}, { wait: true })).rejects.toThrow(
			FunctionInvokeError
		);
	});

	it('throws with the status when the platform refuses', async () => {
		const { provider: p } = provider(json({ error: 'no' }, 401));

		await expect(p.invoke('import-contacts', {}, { wait: false })).rejects.toMatchObject({
			name: 'FunctionInvokeError',
			status: 401
		});
	});

	it('throws when the platform cannot be reached, without the underlying message', async () => {
		const { provider: p } = provider(new Error('connect ECONNREFUSED https://faas.example'));

		await expect(p.invoke('import-contacts', {}, { wait: false })).rejects.toThrow(
			'The function platform could not be reached'
		);
	});

	it('throws when the answer has no activation id', async () => {
		const { provider: p } = provider(json({}, 202));

		await expect(p.invoke('import-contacts', {}, { wait: false })).rejects.toThrow(
			FunctionInvokeError
		);
	});
});

beforeEach(() => {
	for (const key of Object.keys(env)) delete env[key];
	vi.unstubAllGlobals();
});

function configure() {
	env.FUNCTIONS_API_URL = 'http://localhost:3233';
	env.FUNCTIONS_API_KEY = 'k';
}

describe('invokeFunction', () => {
	it('refuses when the API url or key is missing', async () => {
		env.FUNCTIONS_API_URL = 'http://localhost:3233';

		await expect(invokeFunction('import-contacts', { orgId: 'o', jobId: 'j' })).rejects.toThrow(
			FunctionsNotConfiguredError
		);
	});

	it('refuses an unknown provider', async () => {
		configure();
		env.FUNCTIONS_PROVIDER = 'nowhere';

		await expect(invokeFunction('import-contacts', { orgId: 'o', jobId: 'j' })).rejects.toThrow(
			FunctionsNotConfiguredError
		);
	});

	it('starts without waiting by default, in the default namespace', async () => {
		configure();
		const fetchMock = vi.fn(async () => json({ activationId: 'abc' }, 202));
		vi.stubGlobal('fetch', fetchMock);

		const result = await invokeFunction('import-contacts', { orgId: 'o', jobId: 'j' });

		expect(result).toEqual({ activationId: 'abc' });
		expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe(
			'http://localhost:3233/api/v1/namespaces/_/actions/imports/import-contacts?blocking=false'
		);
	});

	it('waits when asked', async () => {
		configure();
		const fetchMock = vi.fn(async () =>
			json({ activationId: 'abc', response: { success: true, result: 1 } })
		);
		vi.stubGlobal('fetch', fetchMock);

		const result = await invokeFunction(
			'import-contacts',
			{ orgId: 'o', jobId: 'j' },
			{ wait: true }
		);

		expect(result).toEqual({ activationId: 'abc', result: 1 });
		expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toContain('blocking=true');
	});
});

describe('buildJob', () => {
	it('names the job after the import job and passes the arguments as environment', () => {
		const job = buildJob('import-contacts', { orgId: 'org-1', jobId: JOB_ID }, k8s, {
			SPACES_BUCKET: 'bucket'
		});

		expect(job.metadata.name).toMatch(new RegExp(`^import-${JOB_ID}-[a-z0-9]+$`));
		expect(job.metadata.name.length).toBeLessThanOrEqual(63);
		expect(job.metadata.labels).toMatchObject({ app: 'turfbuilder-import', env: 'staging' });
		const container = job.spec.template.spec.containers[0];
		expect(container.image).toBe(k8s.image);
		expect(container.env).toEqual(
			expect.arrayContaining([
				{ name: 'ORG_ID', value: 'org-1' },
				{ name: 'JOB_ID', value: JOB_ID },
				{ name: 'SPACES_BUCKET', value: 'bucket' }
			])
		);
	});

	it('takes the database url and storage keys from the secret, never as plain values', () => {
		const job = buildJob('import-contacts', { orgId: 'o', jobId: JOB_ID }, k8s);
		const env = job.spec.template.spec.containers[0].env as { name: string; value?: string }[];

		for (const key of ['DATABASE_URL', 'SPACES_ACCESS_KEY_ID', 'SPACES_SECRET_ACCESS_KEY']) {
			expect(env.find((e) => e.name === key)).toEqual({
				name: key,
				valueFrom: { secretKeyRef: { name: k8s.secretName, key } }
			});
		}
	});

	it('runs as a numeric non-root user, which Kubernetes can verify', () => {
		const job = buildJob('import-contacts', { orgId: 'o', jobId: JOB_ID }, k8s);

		expect(job.spec.template.spec.containers[0].securityContext).toMatchObject({
			runAsNonRoot: true,
			runAsUser: 1000
		});
	});

	it('does not let Kubernetes retry, since the function resumes its own job', () => {
		const job = buildJob('import-contacts', { orgId: 'o', jobId: JOB_ID }, k8s);

		expect(job.spec.backoffLimit).toBe(0);
		expect(job.spec.template.spec.restartPolicy).toBe('Never');
	});

	it.each(['', 'Has Space', '../etc', 'x'.repeat(60)])('refuses the job id %j', (jobId) => {
		expect(() => buildJob('import-contacts', { orgId: 'o', jobId }, k8s)).toThrow(
			FunctionInvokeError
		);
	});
});

describe('createKubernetesProvider', () => {
	function make(response: Response | Error) {
		const fetchMock = vi.fn(async () => {
			if (response instanceof Error) throw response;
			return response;
		});
		return {
			fetchMock,
			provider: createKubernetesProvider({
				...k8s,
				apiUrl: 'https://10.0.0.1:443/',
				token: async () => 'sa-token',
				extraEnv: async () => ({ SPACES_REGION: 'nyc3' }),
				fetch: fetchMock as unknown as typeof fetch
			})
		};
	}

	it('creates the job with the service account token and returns its name', async () => {
		const { provider: p, fetchMock } = make(json({}, 201));

		const result = await p.invoke(
			'import-contacts',
			{ orgId: 'o', jobId: JOB_ID },
			{ wait: false }
		);

		expect(result.activationId).toMatch(new RegExp(`^import-${JOB_ID}-`));
		const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
		expect(url).toBe('https://10.0.0.1:443/apis/batch/v1/namespaces/turfbuilder/jobs');
		expect(init.method).toBe('POST');
		expect((init.headers as Record<string, string>).authorization).toBe('Bearer sa-token');
		const body = JSON.parse(init.body as string);
		expect(body.kind).toBe('Job');
		expect(JSON.stringify(body)).toContain('SPACES_REGION');
	});

	it('treats a job that already exists as started', async () => {
		const { provider: p } = make(json({ reason: 'AlreadyExists' }, 409));

		await expect(
			p.invoke('import-contacts', { orgId: 'o', jobId: JOB_ID }, { wait: false })
		).resolves.toHaveProperty('activationId');
	});

	it('throws with the status when the cluster refuses, for example without permission', async () => {
		const { provider: p } = make(json({ message: 'forbidden' }, 403));

		await expect(
			p.invoke('import-contacts', { orgId: 'o', jobId: JOB_ID }, { wait: false })
		).rejects.toMatchObject({ name: 'FunctionInvokeError', status: 403 });
	});

	it('throws without the underlying message when the cluster cannot be reached', async () => {
		const { provider: p } = make(new Error('connect ECONNREFUSED 10.0.0.1:443'));

		await expect(
			p.invoke('import-contacts', { orgId: 'o', jobId: JOB_ID }, { wait: false })
		).rejects.toThrow('The cluster could not be reached');
	});

	it('cannot wait for a result', async () => {
		const { provider: p, fetchMock } = make(json({}, 201));

		await expect(
			p.invoke('import-contacts', { orgId: 'o', jobId: JOB_ID }, { wait: true })
		).rejects.toThrow(FunctionInvokeError);
		expect(fetchMock).not.toHaveBeenCalled();
	});
});

describe('invokeFunction with the kubernetes provider', () => {
	it('is not configured without an image, a secret or a cluster', async () => {
		env.FUNCTIONS_PROVIDER = 'kubernetes';
		env.IMPORT_JOB_IMAGE = 'img';

		await expect(invokeFunction('import-contacts', { orgId: 'o', jobId: 'j' })).rejects.toThrow(
			FunctionsNotConfiguredError
		);
	});

	it('is not configured outside a cluster when it cannot tell the namespace', async () => {
		env.FUNCTIONS_PROVIDER = 'kubernetes';
		env.IMPORT_JOB_IMAGE = 'img';
		env.IMPORT_JOB_SECRET = 'secret';
		env.KUBERNETES_SERVICE_HOST = '10.0.0.1';

		await expect(invokeFunction('import-contacts', { orgId: 'o', jobId: 'j' })).rejects.toThrow(
			FunctionsNotConfiguredError
		);
	});
});

describe('the export job', () => {
	it('runs the export entrypoint in the job image', () => {
		const job = buildJob('export-contacts', { orgId: 'o', exportId: JOB_ID }, k8s);
		const [container] = job.spec.template.spec.containers;

		expect(job.metadata.name.startsWith(`export-${JOB_ID}-`)).toBe(true);
		expect(container.command).toEqual(['node', 'export-contacts/run-job.js']);
		expect(container.env).toContainEqual({ name: 'EXPORT_ID', value: JOB_ID });
	});
});
