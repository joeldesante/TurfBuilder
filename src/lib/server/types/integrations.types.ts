export interface IntegrationDef {
	id: string;
	name: string;
	description: string;
	/** SVG data URI shown as the logo. */
	logoUrl: string;
	/** When true the tile is non-interactive and shows a tooltip on hover. */
	disabled?: boolean;
	/** Tooltip text shown when the tile is disabled. */
	disabledMessage?: string;
	/** When true the toggle switch is hidden and the integration cannot be disabled. */
	permanent?: boolean;
}
