import { describe, expect, it } from 'vitest';
import { placeTip } from './tip';

const viewport = { width: 400, height: 800 };
const tip = { width: 300, height: 100 };
const button = (left: number, top: number) => ({ left, top, width: 24, height: 24 });

describe('info tip placement', () => {
	it('under the button, on its left edge', () => {
		expect(placeTip(button(40, 100), tip, viewport, 8)).toEqual({ left: 40, top: 132 });
	});

	it('kept inside the viewport sideways', () => {
		expect(placeTip(button(380, 100), tip, viewport, 8)).toEqual({ left: 92, top: 132 });
		expect(placeTip(button(2, 100), tip, viewport, 8)).toEqual({ left: 8, top: 132 });
		expect(placeTip(button(40, 100), { width: 500, height: 100 }, viewport, 8).left).toBe(8); // wider: from the edge
	});

	it('above when only that fits, else under it all the same', () => {
		expect(placeTip(button(40, 750), tip, viewport, 8)).toEqual({ left: 40, top: 642 });
		expect(placeTip(button(40, 60), { width: 300, height: 760 }, viewport, 8)).toEqual({ left: 40, top: 92 });
	});
});
