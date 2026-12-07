import { describe, expect, it, vi } from "vitest";

const { execFile } = vi.hoisted(() => ({ execFile: vi.fn() }));
vi.mock("node:child_process", () => ({ execFile }));

describe.runIf(process.platform === "win32")("Windows cursor visibility", () => {
	it("runs the helpers asynchronously and orders restoration before a new hide", async () => {
		vi.resetModules();
		const { hideCursor, showCursor } = await import("./cursorHider");
		const complete: Array<(error: Error | null) => void> = [];
		execFile.mockImplementation((_program, _args, _options, callback) => {
			complete.push(callback);
		});

		const firstHide = hideCursor();
		const restore = showCursor();
		const nextHide = hideCursor();
		expect(execFile).toHaveBeenCalledTimes(1);
		expect(execFile.mock.calls[0][1][1]).toContain("ShowCursor(False)");
		complete[0](null);
		await expect(firstHide).resolves.toBe(true);

		expect(execFile.mock.calls[1][1][1]).toContain("ShowCursor(True)");
		complete[1](null);
		await expect(restore).resolves.toBe(true);

		expect(execFile.mock.calls[2][1][1]).toContain("ShowCursor(False)");
		complete[2](null);
		await expect(nextHide).resolves.toBe(true);
	});
});
