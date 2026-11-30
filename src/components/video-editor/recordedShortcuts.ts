import {
	type AnnotationRegion,
	type CursorTelemetryPoint,
	DEFAULT_ANNOTATION_STYLE,
} from "./types";

const editingKeys = "ACFLOPTSVWXYZ";
const shiftedKeys = "NSTVZ";

export function isRecordedShortcut(value: unknown): value is string {
	if (typeof value !== "string") return false;
	const match = /^(Ctrl|Cmd)\+(Shift\+)?([A-Z])$/.exec(value);
	return Boolean(match && (match[2] ? shiftedKeys : editingKeys).includes(match[3]));
}

export function buildShortcutAnnotations(
	samples: readonly Pick<CursorTelemetryPoint, "timeMs" | "shortcut">[],
	durationMs: number,
	trackIndex = 0,
): AnnotationRegion[] {
	const regions: AnnotationRegion[] = [];
	for (const { timeMs, shortcut } of samples) {
		if (!isRecordedShortcut(shortcut) || !Number.isFinite(timeMs)) continue;
		const startMs = Math.round(timeMs);
		if (startMs < 0 || startMs >= durationMs) continue;
		const previous = regions[regions.length - 1];
		const endMs = Math.min(durationMs, startMs + 1400);
		if (previous && startMs - previous.startMs < 400) {
			const labels = previous.content.split("  ·  ");
			if (!labels.includes(shortcut)) {
				previous.content = [...labels, shortcut].join("  ·  ");
				previous.textContent = previous.content;
			}
			previous.endMs = Math.max(previous.endMs, endMs);
			continue;
		}
		if (previous) previous.endMs = Math.min(previous.endMs, startMs - 1);
		regions.push({
			id: `recorded-shortcut-${regions.length + 1}`,
			type: "shortcut",
			startMs,
			endMs,
			content: shortcut,
			textContent: shortcut,
			position: { x: 24, y: 78 },
			size: { width: 52, height: 16 },
			style: {
				...DEFAULT_ANNOTATION_STYLE,
				textAlign: "center",
				fontSize: 64,
				backgroundColor: "#151923",
			},
			zIndex: 0,
			trackIndex,
		});
	}
	return regions;
}
