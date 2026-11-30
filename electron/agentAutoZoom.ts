import { buildInteractionZoomSuggestions } from "../src/components/video-editor/timeline/zoomSuggestionUtils";
import {
	clampFocusToDepth,
	DEFAULT_AUTO_ZOOM_DEPTH,
	type CursorTelemetryPoint,
	type ZoomRegion,
} from "../src/components/video-editor/types";

export const AGENT_ZOOM_PREFIX = "agent-auto-zoom-";
/** Use the editor's actual interaction algorithm and camera region format. */
export function buildAgentAutoZoom(
	samples: CursorTelemetryPoint[],
	durationMs: number,
	existing: ZoomRegion[] = [],
) {
	const retained = existing.filter((region) => !region.id.startsWith(AGENT_ZOOM_PREFIX));
	const result = buildInteractionZoomSuggestions({
		cursorTelemetry: samples,
		totalMs: durationMs,
		defaultDurationMs: Math.min(1000, durationMs),
		padMs: 1200,
		reservedSpans: retained.map((r) => ({ start: r.startMs, end: r.endMs })),
	});
	const generated: ZoomRegion[] = result.suggestions
		.map((r, i) => ({
			id: `${AGENT_ZOOM_PREFIX}${i + 1}`,
			startMs: Math.round(r.start),
			endMs: Math.round(r.end),
			depth: DEFAULT_AUTO_ZOOM_DEPTH,
			focus: clampFocusToDepth(r.focus, DEFAULT_AUTO_ZOOM_DEPTH),
			mode: "auto" as const,
		}))
		.filter((r) => r.endMs > r.startMs);
	return {
		zoomRegions: [...retained, ...generated].sort((a, b) => a.startMs - b.startMs),
		status: result.status,
		generatedCount: generated.length,
	};
}
