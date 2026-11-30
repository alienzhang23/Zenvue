import { expect, it } from "vitest";
import { identifyRecordedShortcut } from "./shortcutCapture";

it("emits only whitelisted shortcut labels and excludes plain input and AltGr", () => {
	expect(identifyRecordedShortcut({ keycode: 0x2e, ctrlKey: true })).toBe("Ctrl+C");
	expect(identifyRecordedShortcut({ keycode: 0x2f, ctrlKey: true })).toBe("Ctrl+V");
	expect(identifyRecordedShortcut({ keycode: 0x2c, ctrlKey: true, shiftKey: true })).toBe(
		"Ctrl+Shift+Z",
	);
	expect(identifyRecordedShortcut({ keycode: 0x2e })).toBeUndefined();
	expect(
		identifyRecordedShortcut({ keycode: 0x2f, ctrlKey: true, altKey: true }),
	).toBeUndefined();
	expect(identifyRecordedShortcut({ keycode: 0x02, ctrlKey: true })).toBeUndefined();
});
