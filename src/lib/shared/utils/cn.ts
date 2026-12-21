import { twMerge } from 'tailwind-merge';

export type ClassValue = string | false | null | undefined | ClassValue[];

function flatten(value: ClassValue, out: string[]): void {
	if (!value) return;
	if (Array.isArray(value)) {
		for (const item of value) flatten(item, out);
		return;
	}
	out.push(value);
}

/**
 * Joins class names and resolves Tailwind conflicts, so the last class wins. Put a caller's `class`
 * prop last and it overrides the component's own classes.
 */
export function cn(...inputs: ClassValue[]): string {
	const parts: string[] = [];
	flatten(inputs, parts);
	return twMerge(parts.join(' '));
}
