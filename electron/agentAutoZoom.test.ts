import { expect, it } from "vitest";
import { buildAgentAutoZoom } from "./agentAutoZoom";
import type { CursorTelemetryPoint, ZoomRegion } from "../src/components/video-editor/types";

it("creates editor camera regions for recorded clicks, text drags and typing", () => {
	const samples: CursorTelemetryPoint[] = [
		{ timeMs: 1000, cx: 0.3, cy: 0.4, interactionType: "click" },
		{ timeMs: 1800, cx: 0.6, cy: 0.4, interactionType: "mouseup" },
		{ timeMs: 6000, cx: 0.8, cy: 0.9, typingFocus: { cx: 0.5, cy: 0.6 } },
	];
	const result = buildAgentAutoZoom(samples, 10000);
	expect(result.status).toBe("ok");
	expect(result.generatedCount).toBeGreaterThan(0);
	for (const r of result.zoomRegions) {
		expect(r.mode).toBe("auto");
		expect(r.endMs).toBeGreaterThan(r.startMs);
		expect(r.endMs).toBeLessThanOrEqual(10000);
	}
	expect(result.zoomRegions.some((r) => r.startMs <= 1000 && r.endMs > 1000)).toBe(true);
	expect(result.zoomRegions.some((r) => r.startMs <= 6000 && r.endMs > 6000)).toBe(true);
});
it("does not invent actions from a static pointer or missing telemetry", () => {
	expect(buildAgentAutoZoom([], 10000).status).toBe("no-telemetry");
	expect(
		buildAgentAutoZoom(
			[0, 1000, 2000].map((timeMs) => ({
				timeMs,
				cx: 0.5,
				cy: 0.5,
				interactionType: "move",
			})),
			10000,
		).generatedCount,
	).toBe(0);
});
it("regeneration is idempotent and preserves user regions", () => {
	const manual: ZoomRegion = {
		id: "user-zoom",
		startMs: 5000,
		endMs: 6500,
		depth: 2,
		focus: { cx: 0.5, cy: 0.5 },
		mode: "manual",
	};
	const samples: CursorTelemetryPoint[] = [
		{ timeMs: 1000, cx: 0.3, cy: 0.4, interactionType: "click" },
		{ timeMs: 5500, cx: 0.8, cy: 0.4, interactionType: "click" },
	];
	const first = buildAgentAutoZoom(samples, 10000, [manual]);
	expect(first.zoomRegions).toContainEqual(manual);
	expect(first.generatedCount).toBe(1);
	expect(buildAgentAutoZoom(samples, 10000, first.zoomRegions).zoomRegions).toEqual(
		first.zoomRegions,
	);
});

it("holds focus through a slow multiline selection and centers the selected area", () => {
	const result = buildAgentAutoZoom(
		[
			{ timeMs: 2000, cx: 0.2, cy: 0.3, interactionType: "click", cursorType: "text" },
			{ timeMs: 7000, cx: 0.6, cy: 0.6, interactionType: "mouseup", cursorType: "text" },
		],
		10000,
	);
	expect(result.generatedCount).toBe(1);
	expect(result.zoomRegions[0].startMs).toBeLessThan(2000);
	expect(result.zoomRegions[0].endMs).toBeGreaterThan(7000);
	expect(result.zoomRegions[0].focus.cx).toBeCloseTo(0.4);
	expect(result.zoomRegions[0].focus.cy).toBeCloseTo(0.45);
});

it("keeps a single agent click visible for a readable hold", () => {
	const result = buildAgentAutoZoom(
		[{ timeMs: 5000, cx: 0.5, cy: 0.5, interactionType: "click" }],
		10000,
	);
	expect(result.zoomRegions[0].endMs - result.zoomRegions[0].startMs).toBe(2400);
});
