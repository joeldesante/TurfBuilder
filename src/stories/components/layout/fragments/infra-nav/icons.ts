import type { Component } from 'svelte';
import SquaresFourIcon from 'phosphor-svelte/lib/SquaresFourIcon';
import ChartLineIcon from 'phosphor-svelte/lib/ChartLineIcon';
import BuildingsIcon from 'phosphor-svelte/lib/BuildingsIcon';
import UsersIcon from 'phosphor-svelte/lib/UsersIcon';
import ShieldCheckIcon from 'phosphor-svelte/lib/ShieldCheckIcon';
import ListChecksIcon from 'phosphor-svelte/lib/ListChecksIcon';
import GearIcon from 'phosphor-svelte/lib/GearIcon';
import EnvelopeIcon from 'phosphor-svelte/lib/EnvelopeIcon';
import TrayIcon from 'phosphor-svelte/lib/TrayIcon';
import HeartbeatIcon from 'phosphor-svelte/lib/HeartbeatIcon';
import ArrowSquareOutIcon from 'phosphor-svelte/lib/ArrowSquareOutIcon';
import type { InfraNavIcon } from '$lib/shared/utils/infra-nav';

/** The Phosphor icon for each infra nav entry. */
export const INFRA_NAV_ICONS: Record<InfraNavIcon, Component> = {
	overview: SquaresFourIcon,
	metrics: ChartLineIcon,
	organizations: BuildingsIcon,
	users: UsersIcon,
	admins: ShieldCheckIcon,
	audit: ListChecksIcon,
	settings: GearIcon,
	email: EnvelopeIcon,
	'email-log': TrayIcon,
	health: HeartbeatIcon,
	external: ArrowSquareOutIcon
};
