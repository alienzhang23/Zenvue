import { createElement, type SetStateAction } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { ZoomRegion } from "../types";
import { useZoomRegionCommands } from "./useZoomRegionCommands";

it("updates all zoom depths in one edit and preserves each region's focus, mode, and time", () => {
	const original: ZoomRegion[] = [
		{
			id: "zoom-1",
			startMs: 100,
			endMs: 500,
			depth: 5,
			focus: { cx: 0.9, cy: 0.1 },
			mode: "manual",
		},
		{
			id: "zoom-2",
			startMs: 600,
			endMs: 1000,
			depth: 2,
			focus: { cx: 0.2, cy: 0.7 },
			mode: "auto",
		},
	];
	let regions = original;
	const setZoomRegions = vi.fn((update: SetStateAction<ZoomRegion[]>) => {
		regions = typeof update === "function" ? update(regions) : update;
	});
	let applyToAll:
		| ReturnType<typeof useZoomRegionCommands>["handleApplyZoomDepthToAll"]
		| undefined;

	function CommandHarness() {
		const doNothing = () => {};
		applyToAll = useZoomRegionCommands({
			setSelectedClipId: doNothing,
			videoPath: null,
			setZoomRegions,
			selectedZoomId: null,
			setSelectedZoomId: doNothing,
			setSelectedAnnotationId: doNothing,
			setSelectedAudioId: doNothing,
			setSelectedCaptionId: doNothing,
			setActiveEffectSection: doNothing,
			nextZoomIdRef: { current: 3 },
			autoSuggestedVideoPathRef: { current: null },
			pendingFreshRecordingAutoZoomPathRef: { current: null },
		}).handleApplyZoomDepthToAll;
		return null;
	}
	renderToStaticMarkup(createElement(CommandHarness));

	expect(applyToAll).toBeTypeOf("function");
	applyToAll?.(2);
	expect(setZoomRegions).toHaveBeenCalledTimes(1);
	expect(regions).toEqual([{ ...original[0], depth: 2 }, original[1]]);
	expect(regions[0].focus).toBe(original[0].focus);
	expect(regions[1]).toBe(original[1]);

	const applied = regions;
	applyToAll?.(2);
	expect(regions).toBe(applied);
});
