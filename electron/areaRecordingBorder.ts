export const AREA_BORDER_WIDTH_PX = 2;
/** Keep the selection border and shade strictly outside the captured rectangle (DIPs). */
export const AREA_BORDER_GAP_PX = 2;

export interface AreaRect {
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface OverlayViewport {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

export interface AreaBorderLayout {
	clear: {
		left: number;
		top: number;
		right: number;
		bottom: number;
		height: number;
	};
	border: {
		left: number;
		top: number;
		width: number;
		height: number;
	};
}

export function computeAreaBorderLayout(
	area: AreaRect,
	viewport: OverlayViewport,
	options?: { borderWidth?: number; gap?: number },
): AreaBorderLayout {
	const borderWidth = options?.borderWidth ?? AREA_BORDER_WIDTH_PX;
	const gap = options?.gap ?? AREA_BORDER_GAP_PX;
	const outset = gap + borderWidth;
	const viewportWidth = Math.max(0, viewport.right - viewport.left);
	const viewportHeight = Math.max(0, viewport.bottom - viewport.top);

	const localX = area.x - viewport.left;
	const localY = area.y - viewport.top;

	const clearLeft = Math.max(0, Math.min(viewportWidth, localX - gap));
	const clearTop = Math.max(0, Math.min(viewportHeight, localY - gap));
	const clearRight = Math.max(clearLeft, Math.min(viewportWidth, localX + area.width + gap));
	const clearBottom = Math.max(clearTop, Math.min(viewportHeight, localY + area.height + gap));

	return {
		clear: {
			left: clearLeft,
			top: clearTop,
			right: clearRight,
			bottom: clearBottom,
			height: Math.max(0, clearBottom - clearTop),
		},
		border: {
			left: localX - outset,
			top: localY - outset,
			width: area.width + outset * 2,
			height: area.height + outset * 2,
		},
	};
}
