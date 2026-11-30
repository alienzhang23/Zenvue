import { isRecordedShortcut } from "../../../src/components/video-editor/recordedShortcuts";
import type { HookMouseEvent } from "../types";

const shortcutKeys: Readonly<Record<number, string>> = {
	0x1e: "A",
	0x2e: "C",
	0x21: "F",
	0x26: "L",
	0x31: "N",
	0x18: "O",
	0x19: "P",
	0x1f: "S",
	0x14: "T",
	0x2f: "V",
	0x11: "W",
	0x2d: "X",
	0x15: "Y",
	0x2c: "Z",
};

export function identifyRecordedShortcut(event: HookMouseEvent): string | undefined {
	if (typeof event.keycode !== "number" || event.altKey || (!event.ctrlKey && !event.metaKey))
		return undefined;
	if (event.ctrlKey && event.metaKey) return undefined;
	if (event.metaKey && process.platform !== "darwin") return undefined;
	const key = shortcutKeys[event.keycode];
	if (!key) return undefined;
	const label = `${event.metaKey ? "Cmd" : "Ctrl"}+${event.shiftKey ? "Shift+" : ""}${key}`;
	return isRecordedShortcut(label) ? label : undefined;
}
