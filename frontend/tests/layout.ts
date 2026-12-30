import { expect, type Locator } from '@playwright/test';

type Box = { x: number; y: number; width: number; height: number };
const SLACK = 1; // sub-pixel rounding

/** Every visible control and text block of `frame` (selects, inputs, buttons, texts given by
 * `texts`) inside its width, and no two of them over each other. */
export async function expectLaidOut(frame: Locator, texts = '.caption, .hint') {
	const outer = (await frame.boundingBox()) as Box;
	const boxes: { name: string; box: Box }[] = [];
	for (const item of await frame.locator(`select, input, textarea, button, ${texts}`).all()) {
		if (!(await item.isVisible())) continue;
		const box = (await item.boundingBox()) as Box;
		const name = await item.evaluate(
			(e) => `${e.tagName.toLowerCase()} "${(e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 30)}"`
		);
		expect(box.x, `${name}: left of its frame`).toBeGreaterThanOrEqual(outer.x - SLACK);
		expect(box.x + box.width, `${name}: right of its frame`).toBeLessThanOrEqual(outer.x + outer.width + SLACK);
		boxes.push({ name, box });
	}
	for (let i = 0; i < boxes.length; i++) {
		for (let j = i + 1; j < boxes.length; j++) {
			const [a, b] = [boxes[i].box, boxes[j].box];
			const apart =
				a.x + a.width <= b.x + SLACK ||
				b.x + b.width <= a.x + SLACK ||
				a.y + a.height <= b.y + SLACK ||
				b.y + b.height <= a.y + SLACK;
			expect(apart, `${boxes[i].name} over ${boxes[j].name}`).toBe(true);
		}
	}
}

/** The new entry's fields of `step` come right under its select and before the next step's. */
export async function expectPushedBelow(select: Locator, fields: Locator, next: Locator) {
	const [s, f, n] = (await Promise.all([select, fields, next].map((l) => l.boundingBox()))) as Box[];
	expect(f.y).toBeGreaterThanOrEqual(s.y + s.height - SLACK);
	expect(n.y).toBeGreaterThanOrEqual(f.y + f.height - SLACK);
}
