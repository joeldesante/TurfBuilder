import { render } from 'vitest-browser-svelte';
import { page, userEvent } from '@vitest/browser/context';
import { describe, expect, test } from 'vitest';
import InfraQuickMenu from './InfraQuickMenu.svelte';
import { buildInfraNav } from '$lib/shared/utils/infra-nav';
import { INFRA_PERMISSIONS } from '$lib/shared/types/infra';
// The real stylesheet, so positioning and sizing classes apply as they do in the app.
import '/src/app.css';

const everything = buildInfraNav([...INFRA_PERMISSIONS], [{ label: 'Analytics', url: 'https://analytics.example.com' }]);

describe('InfraQuickMenu', () => {
	test('is closed until the button is pressed', async () => {
		render(InfraQuickMenu, { props: { groups: everything } });

		await expect.element(page.getByRole('link', { name: 'Users' })).not.toBeInTheDocument();
		await page.getByRole('button', { name: 'Infrastructure menu' }).click();
		await expect.element(page.getByRole('link', { name: 'Users', exact: true })).toHaveAttribute('href', '/infra/users');
	});

	test('moves left of a floating button on phones when asked to', async () => {
		render(InfraQuickMenu, { props: { groups: everything, besideFab: true } });

		// Tailwind is not loaded in component tests, so check for the phone-only offset classes.
		const wrapper = page.getByRole('button', { name: 'Infrastructure menu' }).element().closest('.fixed')!;
		expect(wrapper.className).toContain('max-md:right-');
	});

	test('stays in the corner by default', async () => {
		render(InfraQuickMenu, { props: { groups: everything } });

		const wrapper = page.getByRole('button', { name: 'Infrastructure menu' }).element().closest('.fixed')!;
		expect(wrapper.className).not.toContain('max-md:right-');
	});

	test('can be dragged and remembers where it was left', async () => {
		localStorage.removeItem('infra-quick-menu-position');
		render(InfraQuickMenu, { props: { groups: everything } });

		const button = page.getByRole('button', { name: 'Infrastructure menu' }).element();
		const wrapper = button.closest('.fixed') as HTMLElement;
		const rect = button.getBoundingClientRect();
		const fire = (type: string, x: number, y: number, target: Element | Window = wrapper) =>
			target.dispatchEvent(
				new PointerEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, pointerId: 1 })
			);

		fire('pointerdown', rect.left + 5, rect.top + 5, button);
		fire('pointermove', rect.left - 95, rect.top - 95);
		fire('pointerup', rect.left - 95, rect.top - 95);

		const saved = JSON.parse(localStorage.getItem('infra-quick-menu-position')!);
		expect(saved.x).toBeCloseTo(rect.left - 100, 0);
		expect(saved.y).toBeCloseTo(rect.top - 100, 0);
		// Svelte writes the new position to the element on its next update, not synchronously.
		await expect.poll(() => wrapper.style.left).toBe(`${saved.x}px`);
		localStorage.removeItem('infra-quick-menu-position');
	});

	test('lists only the pages the admin can open', async () => {
		render(InfraQuickMenu, { props: { groups: buildInfraNav(['access']), open: true } });

		await expect.element(page.getByRole('link', { name: 'Overview' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Audit log' })).not.toBeInTheDocument();
	});

	test('opens external tools in a new tab', async () => {
		render(InfraQuickMenu, { props: { groups: everything, open: true } });

		const link = page.getByRole('link', { name: /Analytics/ });
		await expect.element(link).toHaveAttribute('target', '_blank');
		await expect.element(link).toHaveAttribute('rel', 'noopener noreferrer');
	});

	test('offers to find users and organizations by what was typed', async () => {
		render(InfraQuickMenu, { props: { groups: everything, open: true } });

		await page.getByPlaceholder('Find a user or organization').fill('ada lovelace');
		await expect
			.element(page.getByRole('link', { name: 'Users matching "ada lovelace"' }))
			.toHaveAttribute('href', '/infra/users?q=ada%20lovelace');
		await expect
			.element(page.getByRole('link', { name: 'Organizations matching "ada lovelace"' }))
			.toHaveAttribute('href', '/infra/orgs?q=ada%20lovelace');
	});

	test('links to the organization being viewed', async () => {
		render(InfraQuickMenu, {
			props: { groups: everything, open: true, currentOrg: { id: 'org-1', name: 'Riverside' } }
		});

		await expect
			.element(page.getByRole('link', { name: 'Open Riverside in infra' }))
			.toHaveAttribute('href', '/infra/orgs/org-1');
	});

	test('Alt+I toggles the menu', async () => {
		render(InfraQuickMenu, { props: { groups: everything } });

		await userEvent.keyboard('{Alt>}i{/Alt}');
		await expect.element(page.getByRole('link', { name: 'Overview' })).toBeVisible();
		await userEvent.keyboard('{Escape}');
		await expect.element(page.getByRole('link', { name: 'Overview' })).not.toBeInTheDocument();
	});
});
