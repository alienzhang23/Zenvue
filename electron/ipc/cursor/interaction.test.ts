import { EventEmitter } from "node:events";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const { fork } = vi.hoisted(() => ({ fork: vi.fn() }));
vi.mock("electron", () => ({
	app: {
		getAppPath: vi.fn(() => "/app"),
		getPath: vi.fn(() => "/tmp"),
		setPath: vi.fn(),
		isReady: vi.fn(() => true),
	},
	utilityProcess: { fork },
}));

import { setIsCursorCaptureActive } from "../state";
import {
	repairBundledUiohookBinaryForCurrentArch,
	shouldStartGlobalInteractionHook,
	startInteractionCapture,
	stopInteractionCapture,
} from "./interaction";

describe("shouldStartGlobalInteractionHook", () => {
	it("does not start the synchronous uiohook event tap on macOS", () => {
		expect(shouldStartGlobalInteractionHook("darwin")).toBe(false);
	});

	it("keeps global interaction capture enabled on Windows and Linux", () => {
		expect(shouldStartGlobalInteractionHook("win32")).toBe(true);
		expect(shouldStartGlobalInteractionHook("linux")).toBe(true);
	});
});

describe.runIf(process.platform === "win32")("Windows interaction capture", () => {
	afterEach(() => {
		stopInteractionCapture();
		setIsCursorCaptureActive(false);
		vi.useRealTimers();
		fork.mockReset();
	});

	it("stops without waiting for readiness or exit and ignores late input", async () => {
		const child = Object.assign(new EventEmitter(), { kill: vi.fn() });
		fork.mockReturnValue(child);
		setIsCursorCaptureActive(true);

		await startInteractionCapture();
		expect(fork).toHaveBeenCalledWith(
			path.join("/app", "electron", "ipc", "cursor", "windowsInteractionHook.cjs"),
			[],
			{ serviceName: "Zenvue input capture" },
		);

		stopInteractionCapture();
		expect(child.kill).toHaveBeenCalledTimes(1);
		expect(() =>
			child.emit("message", { name: "mousedown", event: { x: 10, y: 10 } }),
		).not.toThrow();
		child.emit("spawn");
		expect(child.kill).toHaveBeenCalledTimes(2);
	});

	it("terminates an unresponsive startup", async () => {
		vi.useFakeTimers();
		const child = Object.assign(new EventEmitter(), { kill: vi.fn() });
		fork.mockReturnValue(child);
		setIsCursorCaptureActive(true);

		await startInteractionCapture();
		child.emit("spawn");
		await vi.advanceTimersByTimeAsync(5000);
		expect(child.kill).toHaveBeenCalledTimes(1);
	});

	it("keeps a ready hook running until recording stops", async () => {
		vi.useFakeTimers();
		const child = Object.assign(new EventEmitter(), { kill: vi.fn() });
		fork.mockReturnValue(child);
		setIsCursorCaptureActive(true);

		await startInteractionCapture();
		child.emit("spawn");
		child.emit("message", "ready");
		await vi.advanceTimersByTimeAsync(5000);
		expect(child.kill).not.toHaveBeenCalled();

		stopInteractionCapture();
		expect(child.kill).toHaveBeenCalledTimes(1);
	});
});

describe("repairBundledUiohookBinaryForCurrentArch", () => {
	const tempRoots: string[] = [];

	afterEach(async () => {
		await Promise.all(
			tempRoots
				.splice(0)
				.map((tempRoot) => fs.rm(tempRoot, { recursive: true, force: true })),
		);
	});

	it("promotes the bundled darwin-arm64 prebuild over a stale incompatible build", async () => {
		const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "recordly-uiohook-"));
		tempRoots.push(tempRoot);

		const packageRoot = path.join(tempRoot, "uiohook-napi");
		const prebuildPath = path.join(packageRoot, "prebuilds", "darwin-arm64", "node.napi.node");
		const buildPath = path.join(packageRoot, "build", "Release", "uiohook_napi.node");
		await fs.mkdir(path.dirname(prebuildPath), { recursive: true });
		await fs.mkdir(path.dirname(buildPath), { recursive: true });
		await fs.writeFile(prebuildPath, "arm64-prebuild");
		await fs.writeFile(buildPath, "x64-build");

		const log = vi.fn();
		const repaired = repairBundledUiohookBinaryForCurrentArch(
			Object.assign(
				new Error(
					"mach-o file, but is an incompatible architecture (have 'x86_64', need 'arm64')",
				),
				{
					code: "ERR_DLOPEN_FAILED",
				},
			),
			{ packageRoot, platform: "darwin", arch: "arm64", log },
		);

		expect(repaired).toBe(true);
		expect(await fs.readFile(buildPath, "utf8")).toBe("arm64-prebuild");
		expect(log).toHaveBeenCalledWith(
			"[CursorTelemetry] Repaired stale uiohook-napi binary using bundled darwin-arm64 prebuild.",
		);
	});

	it("does not rewrite binaries for unrelated load failures", async () => {
		const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "recordly-uiohook-"));
		tempRoots.push(tempRoot);

		const packageRoot = path.join(tempRoot, "uiohook-napi");
		const buildPath = path.join(packageRoot, "build", "Release", "uiohook_napi.node");
		await fs.mkdir(path.dirname(buildPath), { recursive: true });
		await fs.writeFile(buildPath, "existing-build");

		const repaired = repairBundledUiohookBinaryForCurrentArch(
			Object.assign(new Error("some other dlopen failure"), {
				code: "ERR_DLOPEN_FAILED",
			}),
			{ packageRoot, platform: "darwin", arch: "arm64" },
		);

		expect(repaired).toBe(false);
		expect(await fs.readFile(buildPath, "utf8")).toBe("existing-build");
	});
});
