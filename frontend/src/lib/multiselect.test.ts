import { describe, expect, it } from 'vitest';
import { namesOf, sameIds, toggledId } from './multiselect';

describe('multi-select choices', () => {
	const choices = [
		{ id: 3, name: 'guest' },
		{ id: 2, name: 'kohai' },
		{ id: 1, name: 'senpai' }
	];

	it('the chosen names, in the choices’ order', () => {
		expect(namesOf(choices, [1, 3])).toEqual(['guest', 'senpai']);
		expect(namesOf(choices, [9])).toEqual([]);
	});

	it('an ID added or removed, kept sorted', () => {
		expect(toggledId([3, 1], 2)).toEqual([1, 2, 3]);
		expect(toggledId([1, 2, 3], 2)).toEqual([1, 3]);
		expect(toggledId(['b'], 'a')).toEqual(['a', 'b']);
		expect(toggledId(['a', 'a'], 'b')).toEqual(['a', 'a', 'b']);
	});

	it('two selections compared whatever their order', () => {
		expect(sameIds([1, 2], [2, 1])).toBe(true);
		expect(sameIds([1, 2], [1])).toBe(false);
		expect(sameIds([1, 2], [1, 3])).toBe(false);
	});
});
