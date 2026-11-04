export type AreaRect = { x: number; y: number; width: number; height: number };
export type AreaHandle = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

export const AREA_HANDLES: AreaHandle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
/** Matches MIN_CAPTURE_AREA_SIZE in electron/ipc/sourceArea.ts. */
export const MIN_AREA_SIZE = 32;

type Bounds = { width: number; height: number };

function clamp(value: number, min: number, max: number) {
	return Math.min(max, Math.max(min, value));
}

/**
 * Puts the origin at the top-left corner when a drag went up or left, and keeps
 * the rectangle inside the overlay.
 */
export function normalizeAreaRect(rect: AreaRect, bounds: Bounds): AreaRect {
	const left = clamp(Math.min(rect.x, rect.x + rect.width), 0, bounds.width);
	const right = clamp(Math.max(rect.x, rect.x + rect.width), 0, bounds.width);
	const top = clamp(Math.min(rect.y, rect.y + rect.height), 0, bounds.height);
	const bottom = clamp(Math.max(rect.y, rect.y + rect.height), 0, bounds.height);
	return {
		x: Math.round(left),
		y: Math.round(top),
		width: Math.round(right - left),
		height: Math.round(bottom - top),
	};
}

/** Moves the rectangle by a drag offset without letting it leave the overlay. */
export function moveAreaRect(rect: AreaRect, dx: number, dy: number, bounds: Bounds): AreaRect {
	return {
		...rect,
		x: clamp(Math.round(rect.x + dx), 0, Math.max(0, bounds.width - rect.width)),
		y: clamp(Math.round(rect.y + dy), 0, Math.max(0, bounds.height - rect.height)),
	};
}

/** Drags one edge or corner; dragging past the opposite edge flips the rectangle. */
export function resizeAreaRect(
	rect: AreaRect,
	handle: AreaHandle,
	dx: number,
	dy: number,
	bounds: Bounds,
): AreaRect {
	let left = rect.x;
	let top = rect.y;
	let right = rect.x + rect.width;
	let bottom = rect.y + rect.height;
	if (handle.includes("w")) left += dx;
	if (handle.includes("e")) right += dx;
	if (handle.includes("n")) top += dy;
	if (handle.includes("s")) bottom += dy;
	return normalizeAreaRect(
		{ x: left, y: top, width: right - left, height: bottom - top },
		bounds,
	);
}

export function rectContains(rect: AreaRect, x: number, y: number): boolean {
	return x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height;
}

/** The frontmost entry under the point, from a list ordered front to back. */
export function frontmostAt<T extends { rect: AreaRect }>(
	entries: T[],
	x: number,
	y: number,
): T | null {
	return entries.find((entry) => rectContains(entry.rect, x, y)) ?? null;
}

/** Fits a preset inside the existing selection, keeping its center. */
export function fitAreaAspectRatio(rect: AreaRect, ratio: number, bounds?: Bounds): AreaRect {
	let width = Math.max(
		Math.min(rect.width, rect.height * ratio),
		MIN_AREA_SIZE,
		MIN_AREA_SIZE * ratio,
	);
	if (bounds) width = Math.min(width, bounds.width, bounds.height * ratio);
	const height = width / ratio;
	const x = rect.x + (rect.width - width) / 2;
	const y = rect.y + (rect.height - height) / 2;
	return {
		x: Math.round(bounds ? clamp(x, 0, bounds.width - width) : x),
		y: Math.round(bounds ? clamp(y, 0, bounds.height - height) : y),
		width: Math.round(width),
		height: Math.round(height),
	};
}

/** Keeps the opposite corner fixed; edge handles scale about the other edge's midpoint. */
export function resizeAreaRectWithRatio(
	rect: AreaRect,
	handle: AreaHandle,
	dx: number,
	dy: number,
	bounds: Bounds,
	ratio: number,
): AreaRect {
	const horizontal = handle.includes("w") || handle.includes("e");
	const vertical = handle.includes("n") || handle.includes("s");
	const sx = handle.includes("w") ? -1 : 1;
	const sy = handle.includes("n") ? -1 : 1;
	const anchorX = horizontal ? (sx < 0 ? rect.x + rect.width : rect.x) : rect.x + rect.width / 2;
	const anchorY = vertical ? (sy < 0 ? rect.y + rect.height : rect.y) : rect.y + rect.height / 2;
	const widthFromX = rect.width + sx * dx;
	const widthFromY = (rect.height + sy * dy) * ratio;
	let width = !horizontal
		? widthFromY
		: !vertical
			? widthFromX
			: Math.abs(dx) >= Math.abs(dy * ratio)
				? widthFromX
				: widthFromY;
	const maxWidth = horizontal
		? sx < 0
			? anchorX
			: bounds.width - anchorX
		: 2 * Math.min(anchorX, bounds.width - anchorX);
	const maxHeight = vertical
		? sy < 0
			? anchorY
			: bounds.height - anchorY
		: 2 * Math.min(anchorY, bounds.height - anchorY);
	width = Math.min(
		Math.max(width, Math.max(MIN_AREA_SIZE, MIN_AREA_SIZE * ratio)),
		maxWidth,
		maxHeight * ratio,
	);
	const height = width / ratio;
	return {
		x: Math.round(horizontal ? (sx < 0 ? anchorX - width : anchorX) : anchorX - width / 2),
		y: Math.round(vertical ? (sy < 0 ? anchorY - height : anchorY) : anchorY - height / 2),
		width: Math.round(width),
		height: Math.round(height),
	};
}
