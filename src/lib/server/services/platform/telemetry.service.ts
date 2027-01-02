// @abac-public-file telemetry plumbing; no org data
import { logger } from '$lib/server/utils/logger.util';
import type { ObservabilitySettings } from '$lib/shared/types/system-settings.types';
import type { TelemetryControl } from '$lib/server/types/telemetry.types';

const CONTROL = Symbol.for('turfbuilder.telemetry');

let appliedKey: string | null = null;

export function applyTelemetry(settings: ObservabilitySettings['telemetry']): void {
	const control = (globalThis as Record<symbol, unknown>)[CONTROL] as TelemetryControl | undefined;
	// Absent when the instrumentation did not run, such as in tests.
	if (!control) return;

	const traces = settings.tracesEndpoint || null;
	const logs = settings.logsEndpoint || null;
	const key = JSON.stringify([traces, logs]);
	if (key === appliedKey) return;
	appliedKey = key;

	try {
		control.setTraces(traces);
		control.setLogs(logs);
		// Whether each export is on, not where: endpoints stay out of logs.
		logger.info({ traces: Boolean(traces), logs: Boolean(logs) }, 'Telemetry export configured');
	} catch (err) {
		logger.error({ err }, 'Telemetry export could not be configured; it keeps its previous setup');
	}
}
