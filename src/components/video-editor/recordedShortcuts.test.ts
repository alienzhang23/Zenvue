import { expect, it } from "vitest";
import { buildShortcutAnnotations } from "./recordedShortcuts";

it("groups quick combinations into an editable lane and ends them within the source", () => {
	const result = buildShortcutAnnotations(
		[
			{ timeMs: 100, shortcut: "A" },
			{ timeMs: 150, shortcut: "Ctrl+C" },
			{ timeMs: 200, shortcut: "Ctrl+C" },
			{ timeMs: 400, shortcut: "Ctrl+V" },
			{ timeMs: 800, shortcut: "Ctrl+Shift+Z" },
			{ timeMs: 1000, shortcut: "Ctrl+S" },
		],
		1000,
		3,
	);
	expect(result).toMatchObject([
		{ type: "shortcut", trackIndex: 3, content: "Ctrl+C  ·  Ctrl+V", startMs: 150, endMs: 799 },
		{ type: "shortcut", trackIndex: 3, content: "Ctrl+Shift+Z", startMs: 800, endMs: 1000 },
	]);
});
