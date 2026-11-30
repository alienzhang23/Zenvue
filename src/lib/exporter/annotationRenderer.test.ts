import { expect, it, vi } from "vitest";
import { DEFAULT_ANNOTATION_STYLE, type AnnotationRegion } from "@/components/video-editor/types";
import { renderAnnotations } from "./annotationRenderer";
import { getSpotlightOpacity } from "@/components/video-editor/videoPlayback/annotationVisibility";
import { normalizeProjectEditor } from "@/components/video-editor/projectPersistence";

const spotlight: AnnotationRegion = {
	id: "spotlight",
	type: "spotlight",
	content: "",
	startMs: 100,
	endMs: 500,
	position: { x: 25, y: 20 },
	size: { width: 50, height: 60 },
	style: DEFAULT_ANNOTATION_STYLE,
	zIndex: 0,
	spotlightOpacity: 80,
	spotlightFadeMs: 100,
};

it("composites the same animated opacity around the transformed spotlight opening", async () => {
	const ctx = {
		save: vi.fn(),
		restore: vi.fn(),
		beginPath: vi.fn(),
		rect: vi.fn(),
		fill: vi.fn(),
		fillStyle: "",
	};
	await renderAnnotations(
		ctx as unknown as CanvasRenderingContext2D,
		[spotlight],
		200,
		100,
		150,
		1,
		undefined,
		{ scale: 2, x: -100, y: -30 },
	);
	expect(getSpotlightOpacity(spotlight, 150)).toBe(0.4);
	expect(getSpotlightOpacity(spotlight, 300)).toBe(0.8);
	expect(getSpotlightOpacity(spotlight, 475)).toBe(0.2);
	expect(ctx.rect.mock.calls).toEqual([
		[0, 0, 200, 100],
		[0, 10, 200, 90],
	]);
	expect(ctx.fillStyle).toBe("rgba(0, 0, 0, 0.4)");
	expect(ctx.fill).toHaveBeenCalledWith("evenodd");
});

it("excludes hidden overlays and timestamps outside the effect", async () => {
	const ctx = { save: vi.fn() } as unknown as CanvasRenderingContext2D;
	await renderAnnotations(ctx, [{ ...spotlight, hidden: true }], 200, 100, 300);
	await renderAnnotations(ctx, [spotlight], 200, 100, 501);
	expect(ctx.save).not.toHaveBeenCalled();
});

it("pins shortcut labels to the output when the recording camera zooms", async () => {
	const ctx = {
		save: vi.fn(),
		restore: vi.fn(),
		beginPath: vi.fn(),
		rect: vi.fn(),
		clip: vi.fn(),
		measureText: vi.fn(() => ({ width: 20 })),
		fillText: vi.fn(),
	};
	await renderAnnotations(
		ctx as unknown as CanvasRenderingContext2D,
		[{ ...spotlight, type: "shortcut", content: "Ctrl+C" }],
		200, 100, 300, 1, undefined,
		{ scale: 3, x: -180, y: -60 },
		{ x: 15, y: 10, width: 170, height: 80 },
	);
	expect(ctx.rect).toHaveBeenCalledWith(50, 20, 100, 60);
	expect(ctx.fillText).toHaveBeenCalledWith("Ctrl+C", 100, 50);
});

it("keeps effect controls and hidden shortcut layers when reopening a project", () => {
	const shortcut: AnnotationRegion = {
		...spotlight,
		id: "shortcut",
		type: "shortcut",
		content: "Ctrl+C",
		hidden: true,
	};
	expect(
		normalizeProjectEditor({ annotationRegions: [spotlight, shortcut] }).annotationRegions,
	).toMatchObject([
		{ type: "spotlight", spotlightOpacity: 80, spotlightFadeMs: 100 },
		{ type: "shortcut", content: "Ctrl+C", hidden: true },
	]);
});
