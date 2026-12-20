// Where an info tip ($lib/InfoTip.svelte) opens: under its button, else above it when
// only that fits, always inside the viewport (pure geometry, in CSS pixels).

export interface Box {
	left: number;
	top: number;
	width: number;
	height: number;
}

/** The tip's top-left corner: aligned on the button's left edge, `gap` away from it
 * and from the viewport's edges. */
export function placeTip(
	button: Box,
	tip: { width: number; height: number },
	viewport: { width: number; height: number },
	gap: number
) {
	const maxLeft = Math.max(gap, viewport.width - tip.width - gap);
	const left = Math.min(Math.max(button.left, gap), maxLeft);
	const below = button.top + button.height + gap;
	const above = button.top - gap - tip.height;
	const fitsBelow = below + tip.height + gap <= viewport.height;
	const top = fitsBelow || above < gap ? Math.max(gap, below) : above;
	return { left, top };
}
