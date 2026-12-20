import { describe, expect, it } from 'vitest';
import { cell, cellsOf, inGroups, sameCells, toBody, toggled } from './matrix';

describe('the matrix of groups and entitlements', () => {
	const rows = [
		{ group: 2, entitlements: ['none', 'kanninkan'] },
		{ group: 1, entitlements: ['standard'] },
		{ group: 3, entitlements: [] }
	];

	it('its ticked boxes, sorted', () => {
		expect(cell(1, 'none')).toBe('1:none');
		expect(cellsOf(rows)).toEqual(['1:standard', '2:kanninkan', '2:none']);
		expect(cellsOf([])).toEqual([]);
	});

	it('a box ticked, then cleared', () => {
		const ticked = toggled(cellsOf(rows), 3, 'none');
		expect(ticked).toEqual(['1:standard', '2:kanninkan', '2:none', '3:none']);
		expect(toggled(ticked, 3, 'none')).toEqual(cellsOf(rows));
	});

	it('compared with the saved ones', () => {
		expect(sameCells(['1:a', '2:b'], ['1:a', '2:b'])).toBe(true);
		expect(sameCells(['1:a', '2:b'], ['1:a', '2:c'])).toBe(false);
		expect(sameCells(['1:a'], ['1:a', '2:b'])).toBe(false);
	});

	it('a removed group takes its boxes', () => {
		expect(inGroups(['1:a', '12:b', '2:c'], [2, 12])).toEqual(['12:b', '2:c']);
	});

	it('sent whole: every group, even without a box', () => {
		expect(toBody(['1:standard', '12:none', '2:kanninkan', '2:none'], [1, 2, 12, 3])).toEqual([
			{ group: 1, entitlements: ['standard'] },
			{ group: 2, entitlements: ['kanninkan', 'none'] },
			{ group: 12, entitlements: ['none'] },
			{ group: 3, entitlements: [] }
		]);
	});
});
