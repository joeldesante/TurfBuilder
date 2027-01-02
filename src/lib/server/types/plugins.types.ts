import type { PluginManifest } from '$plugins/types';

export interface InstalledPlugin {
	manifest: PluginManifest;
	config: Record<string, unknown>;
}
