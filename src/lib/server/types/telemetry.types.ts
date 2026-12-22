/**
 * Points the OpenTelemetry exporters at the endpoints in the infra dashboard.
 * The SDK itself starts in src/instrumentation.server.ts, before settings can
 * be read, and exposes this control on globalThis. Called on every request;
 * it only reconfigures when the settings changed.
 *
 * Auth headers are not settings: the exporters read them from
 * OTEL_EXPORTER_OTLP_TRACES_HEADERS and OTEL_EXPORTER_OTLP_LOGS_HEADERS, so
 * credentials stay out of the database.
 */

export interface TelemetryControl {
	setTraces(url: string | null): void;
	setLogs(url: string | null): void;
}
