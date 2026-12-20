import { describe, expect, it } from "vitest";
import {
	AREA_BORDER_GAP_PX,
	AREA_BORDER_WIDTH_PX,
	computeAreaBorderLayout,
} from "./areaRecordingBorder";

describe("computeAreaBorderLayout", () => {
	it("places the border inner edge and dimmer cutout strictly outside the capture area", () => {
		const area = { x: 200, y: 120, width: 800, height: 600 };
		const viewport = { left: 0, top: 0, right: 1920, bottom: 1080 };
		const layout = computeAreaBorderLayout(area, viewport);

		expect(layout.clear).toEqual({
			left: 200 - AREA_BORDER_GAP_PX,
			top: 120 - AREA_BORDER_GAP_PX,
			right: 1000 + AREA_BORDER_GAP_PX,
			bottom: 720 + AREA_BORDER_GAP_PX,
			height: 600 + AREA_BORDER_GAP_PX * 2,
		});

		const innerLeft = layout.border.left + AREA_BORDER_WIDTH_PX;
		const innerTop = layout.border.top + AREA_BORDER_WIDTH_PX;
		const innerRight = layout.border.left + layout.border.width - AREA_BORDER_WIDTH_PX;
		const innerBottom = layout.border.top + layout.border.height - AREA_BORDER_WIDTH_PX;

		expect(innerLeft).toBe(200 - AREA_BORDER_GAP_PX);
		expect(innerTop).toBe(120 - AREA_BORDER_GAP_PX);
		expect(innerRight).toBe(1000 + AREA_BORDER_GAP_PX);
		expect(innerBottom).toBe(720 + AREA_BORDER_GAP_PX);
	});

	it("keeps the border outside even when the capture area touches display edges", () => {
		const area = { x: 0, y: 0, width: 1920, height: 1080 };
		const viewport = { left: 0, top: 0, right: 1920, bottom: 1080 };
		const layout = computeAreaBorderLayout(area, viewport);

		expect(layout.clear).toEqual({
			left: 0,
			top: 0,
			right: 1920,
			bottom: 1080,
			height: 1080,
		});
		expect(layout.border.left + AREA_BORDER_WIDTH_PX).toBeLessThanOrEqual(-AREA_BORDER_GAP_PX);
		expect(layout.border.top + AREA_BORDER_WIDTH_PX).toBeLessThanOrEqual(-AREA_BORDER_GAP_PX);
		expect(
			layout.border.left + layout.border.width - AREA_BORDER_WIDTH_PX,
		).toBeGreaterThanOrEqual(1920 + AREA_BORDER_GAP_PX);
		expect(
			layout.border.top + layout.border.height - AREA_BORDER_WIDTH_PX,
		).toBeGreaterThanOrEqual(1080 + AREA_BORDER_GAP_PX);
	});
});
