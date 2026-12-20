// The Accesses page's matrix of groups (rows) × entitlements (columns): a draft is the sorted
// list of its ticked boxes, "<group>:<entitlement>", compared with the saved one (Save, Cancel).
import type { GroupEntitlements } from '#lib/api/types.js';

export const cell = (group: number, entitlement: string) => `${group}:${entitlement}`;

/** The ticked boxes of the server's matrix. */
export const cellsOf = (rows: GroupEntitlements[]): string[] =>
	rows.flatMap((row) => row.entitlements.map((e) => cell(row.group, e))).sort();

/** The box ticked or cleared. */
export function toggled(cells: string[], group: number, entitlement: string): string[] {
	const c = cell(group, entitlement);
	return cells.includes(c) ? cells.filter((x) => x !== c) : [...cells, c].sort();
}

export const sameCells = (a: string[], b: string[]) => a.length === b.length && a.every((c, i) => c === b[i]);

/** Only the boxes of groups that still exist (one was removed meanwhile). */
export const inGroups = (cells: string[], groups: number[]) =>
	cells.filter((c) => groups.includes(Number(c.slice(0, c.indexOf(':')))));

/** The whole matrix for the server: every group, its entitlements. */
export const toBody = (cells: string[], groups: number[]): GroupEntitlements[] =>
	groups.map((group) => ({
		group,
		entitlements: cells.filter((c) => c.startsWith(`${group}:`)).map((c) => c.slice(c.indexOf(':') + 1))
	}));
