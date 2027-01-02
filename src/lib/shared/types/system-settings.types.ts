/** A system setting's current value, as the settings page receives it. */
export interface SystemSettingValue {
	key: string;
	value: string;
	/** ISO timestamp of the last save; null when it has never been saved. */
	updatedAt: string | null;
}

/** A system setting as stored in the database. */
export interface StoredSetting {
	value: string;
	updatedAt: Date;
}

/** Settings sent to every browser (`locals.config`). */
export interface PublicSettings {
	base_url: string;
	application_name: string;
	header_content: string;
	cat_gifs_enabled: boolean;
}

/**
 * Analytics and telemetry configuration.
 */
export interface ObservabilitySettings {
	analytics: { provider: 'none' | 'posthog'; posthogHost: string; posthogToken: string };
	telemetry: { tracesEndpoint: string; logsEndpoint: string };
}
