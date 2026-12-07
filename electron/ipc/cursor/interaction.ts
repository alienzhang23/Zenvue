import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { app, utilityProcess } from "electron";
import {
	hasLoggedInteractionHookFailure,
	interactionCaptureCleanup,
	isCursorCaptureActive,
	lastLeftClick,
	selectedSource,
	setHasLoggedInteractionHookFailure,
	setInteractionCaptureCleanup,
	setLastLeftClick,
	setLinuxCursorScreenPoint,
} from "../state";
import type {
	CursorInteractionType,
	HookEventListener,
	HookMouseEvent,
	UiohookLike,
	UiohookModuleNamespace,
} from "../types";
import { getScreen, parseWindowId } from "../utils";
import { identifyRecordedShortcut } from "./shortcutCapture";
import {
	getCursorCaptureElapsedMs,
	getHookCursorScreenPoint,
	getNormalizedCursorPoint,
	isCursorCapturePaused,
	pushCursorSample,
} from "./telemetry";
import { TypingCapture } from "./typingCapture";

const typingCapture = new TypingCapture();
const pressedShortcutKeys = new Set<number>();

const nodeRequire = createRequire(import.meta.url);

export function normalizeHookMouseButton(rawButton: unknown): 1 | 2 | 3 {
	if (typeof rawButton !== "number" || !Number.isFinite(rawButton)) {
		return 1;
	}

	if (rawButton === 2 || rawButton === 39) {
		return 2;
	}

	if (rawButton === 3 || rawButton === 38) {
		return 3;
	}

	return 1;
}

export function getHookMouseButton(event: HookMouseEvent | null | undefined): 1 | 2 | 3 {
	return normalizeHookMouseButton(
		event?.button ?? event?.mouseButton ?? event?.data?.button ?? event?.data?.mouseButton,
	);
}

export function resetKeyboardCapture() {
	typingCapture.reset();
	pressedShortcutKeys.clear();
}

export function stopInteractionCapture() {
	resetKeyboardCapture();
	if (interactionCaptureCleanup) {
		interactionCaptureCleanup();
		setInteractionCaptureCleanup(null);
	}
}

function isUiohookLike(value: unknown): value is UiohookLike {
	const candidate = value as Partial<UiohookLike> | null;
	return typeof candidate?.on === "function" && typeof candidate?.start === "function";
}

function resolveUiohookModule(moduleExports: UiohookModuleNamespace) {
	const defaultExport = moduleExports.default;

	if (moduleExports.uIOhook) {
		return moduleExports.uIOhook;
	}

	if (moduleExports.uiohook) {
		return moduleExports.uiohook;
	}

	if (moduleExports.Uiohook) {
		return moduleExports.Uiohook;
	}

	if (isUiohookLike(defaultExport)) {
		return defaultExport;
	}

	if (defaultExport?.uIOhook) {
		return defaultExport.uIOhook;
	}

	if (defaultExport?.uiohook) {
		return defaultExport.uiohook;
	}

	if (defaultExport?.Uiohook) {
		return defaultExport.Uiohook;
	}

	return null;
}

function shouldRepairBundledUiohookBinary(error: unknown): error is NodeJS.ErrnoException {
	if (process.platform !== "darwin") {
		return false;
	}

	if (process.arch !== "arm64") {
		return false;
	}

	const candidate = error as NodeJS.ErrnoException | null;
	return (
		candidate?.code === "ERR_DLOPEN_FAILED" &&
		typeof candidate.message === "string" &&
		candidate.message.includes("incompatible architecture")
	);
}

export function repairBundledUiohookBinaryForCurrentArch(
	error: unknown,
	options?: {
		packageRoot?: string;
		platform?: NodeJS.Platform;
		arch?: string;
		log?: (message: string) => void;
	},
) {
	const platform = options?.platform ?? process.platform;
	const arch = options?.arch ?? process.arch;

	if (platform !== "darwin" || arch !== "arm64") {
		return false;
	}

	const candidate = error as NodeJS.ErrnoException | null;
	if (
		candidate?.code !== "ERR_DLOPEN_FAILED" ||
		typeof candidate.message !== "string" ||
		!candidate.message.includes("incompatible architecture")
	) {
		return false;
	}

	const packageRoot =
		options?.packageRoot ?? path.dirname(nodeRequire.resolve("uiohook-napi/package.json"));
	const prebuildPath = path.join(packageRoot, "prebuilds", `darwin-${arch}`, "node.napi.node");
	const buildPath = path.join(packageRoot, "build", "Release", "uiohook_napi.node");

	if (!fs.existsSync(prebuildPath)) {
		return false;
	}

	try {
		fs.mkdirSync(path.dirname(buildPath), { recursive: true });
		fs.copyFileSync(prebuildPath, buildPath);
		(options?.log ?? console.warn)(
			"[CursorTelemetry] Repaired stale uiohook-napi binary using bundled darwin-arm64 prebuild.",
		);
		return true;
	} catch {
		return false;
	}
}

function loadUiohookModule() {
	try {
		const moduleExports = nodeRequire("uiohook-napi") as UiohookModuleNamespace;
		return resolveUiohookModule(moduleExports);
	} catch (error) {
		if (!shouldRepairBundledUiohookBinary(error)) {
			throw error;
		}

		if (!repairBundledUiohookBinaryForCurrentArch(error)) {
			throw error;
		}

		delete nodeRequire.cache[nodeRequire.resolve("uiohook-napi")];
		const moduleExports = nodeRequire("uiohook-napi") as UiohookModuleNamespace;
		return resolveUiohookModule(moduleExports);
	}
}

export function shouldStartGlobalInteractionHook(platform: NodeJS.Platform = process.platform) {
	// On macOS, uiohook can block forever while its native event tap starts
	// (notably when Accessibility permission is unavailable or stale). Because
	// start() executes synchronously, that freezes Electron's main thread and
	// makes every window, including the recording HUD, unresponsive. Cursor
	// position and visual-state telemetry still come from the existing native
	// macOS monitor and Electron sampler.
	return platform !== "darwin";
}

export function recordCursorMouseDown(button: 1 | 2 | 3, screenPoint?: { x: number; y: number }) {
	if (!isCursorCaptureActive || isCursorCapturePaused()) {
		return;
	}

	const point = getNormalizedCursorPoint({ excludeOutsideArea: true, screenPoint });
	typingCapture.click(button === 1 ? point : null);
	if (!point) {
		return;
	}

	const timeMs = getCursorCaptureElapsedMs();
	let interactionType: CursorInteractionType = "click";

	if (button === 2) {
		interactionType = "right-click";
	} else if (button === 3) {
		interactionType = "middle-click";
	} else {
		const thresholdMs = 350;
		const distance = lastLeftClick
			? Math.hypot(point.cx - lastLeftClick.cx, point.cy - lastLeftClick.cy)
			: Number.POSITIVE_INFINITY;

		if (lastLeftClick && timeMs - lastLeftClick.timeMs <= thresholdMs && distance <= 0.04) {
			interactionType = "double-click";
		}

		setLastLeftClick({ timeMs, cx: point.cx, cy: point.cy });
	}

	pushCursorSample(point.cx, point.cy, timeMs, interactionType);
}

export function recordCursorMouseUp(screenPoint?: { x: number; y: number }) {
	if (!isCursorCaptureActive || isCursorCapturePaused()) {
		return;
	}

	const point = getNormalizedCursorPoint({ excludeOutsideArea: true, screenPoint });
	if (!point) {
		return;
	}

	pushCursorSample(point.cx, point.cy, getCursorCaptureElapsedMs(), "mouseup");
}

export function recordTypingKey(event: HookMouseEvent) {
	if (!isCursorCaptureActive || isCursorCapturePaused()) {
		typingCapture.reset();
		return;
	}
	const timeMs = getCursorCaptureElapsedMs();
	const shortcut = identifyRecordedShortcut(event);
	if (shortcut && typeof event.keycode === "number" && !pressedShortcutKeys.has(event.keycode)) {
		pressedShortcutKeys.add(event.keycode);
		const position = typingCapture.isCaretOutsideCapture()
			? null
			: getNormalizedCursorPoint({ excludeOutsideArea: true });
		if (position)
			pushCursorSample(position.cx, position.cy, timeMs, "move", undefined, undefined, shortcut);
	}
	const focus = typingCapture.key(event, timeMs);
	const pointer = getNormalizedCursorPoint();
	if (focus && pointer)
		pushCursorSample(pointer.cx, pointer.cy, timeMs, "move", undefined, focus);
}

export function recordCaretPosition(
	physicalPoint?: { x: number; y: number },
	foregroundWindowId?: number,
) {
	const captureWindowId = selectedSource?.id?.startsWith("window:")
		? parseWindowId(selectedSource.id)
		: null;
	const caret =
		physicalPoint && isCursorCaptureActive
			? captureWindowId && captureWindowId !== foregroundWindowId
				? null
				: getNormalizedCursorPoint({
						excludeOutsideArea: true,
						screenPoint: getScreen().screenToDipPoint(physicalPoint),
					})
			: undefined;
	const timeMs = getCursorCaptureElapsedMs();
	if (isCursorCapturePaused()) typingCapture.reset();
	const focus = typingCapture.updateCaret(caret, timeMs);
	if (!focus || !isCursorCaptureActive || isCursorCapturePaused()) return;
	const pointer = getNormalizedCursorPoint();
	if (pointer) pushCursorSample(pointer.cx, pointer.cy, timeMs, "move", undefined, focus);
}

export function getHookCursorDipPoint(event: HookMouseEvent) {
	const point = getHookCursorScreenPoint(event);
	if (!point || process.platform === "linux") return undefined;
	return process.platform === "win32" ? getScreen().screenToDipPoint(point) : point;
}

function startWindowsInteractionHook(
	handlers: Record<"mousedown" | "mouseup" | "keydown" | "keyup", HookEventListener>,
) {
	const child = utilityProcess.fork(
		path.join(app.getAppPath(), "electron", "ipc", "cursor", "windowsInteractionHook.cjs"),
		[],
		{ serviceName: "Zenvue input capture" },
	);
	let stopping = false;
	const stop = () => {
		if (stopping) return;
		clearTimeout(startupTimeout);
		stopping = true;
		child.kill();
	};
	const startupTimeout = setTimeout(() => {
		console.warn("[CursorTelemetry] Windows interaction capture did not start in time.");
		stop();
	}, 5000);
	child.once("spawn", () => {
		if (stopping) child.kill();
	});
	child.on(
		"message",
		(message: "ready" | { name: keyof typeof handlers; event: HookMouseEvent }) => {
			if (stopping) return;
			if (message === "ready") clearTimeout(startupTimeout);
			else handlers[message.name](message.event);
		},
	);
	child.once("exit", (code) => {
		clearTimeout(startupTimeout);
		if (!stopping) {
			console.warn("[CursorTelemetry] Windows interaction capture exited:", code);
		}
	});
	// Native hook shutdown can block. Terminate the dedicated process without
	// waiting so the recording can finish even when the hook is unresponsive.
	setInteractionCaptureCleanup(stop);
}

export async function startInteractionCapture() {
	if (!isCursorCaptureActive) {
		return;
	}

	if (!["darwin", "win32", "linux"].includes(process.platform)) {
		return;
	}

	if (!shouldStartGlobalInteractionHook()) {
		console.warn("[CursorTelemetry] Skipping the blocking global interaction hook on macOS.");
		return;
	}

	stopInteractionCapture();

	const onMouseDown = (event: HookMouseEvent) => {
		recordCursorMouseDown(getHookMouseButton(event), getHookCursorDipPoint(event));
	};
	const onMouseUp = (event: HookMouseEvent) => {
		recordCursorMouseUp(getHookCursorDipPoint(event));
	};
	const onKeyDown = (event: HookMouseEvent) => recordTypingKey(event);
	const onKeyUp = (event: HookMouseEvent) => {
		if (typeof event.keycode === "number") pressedShortcutKeys.delete(event.keycode);
	};

	try {
		if (process.platform === "win32") {
			startWindowsInteractionHook({
				mousedown: onMouseDown,
				mouseup: onMouseUp,
				keydown: onKeyDown,
				keyup: onKeyUp,
			});
			return;
		}

		const hook = loadUiohookModule();
		console.log(
			"[CursorTelemetry] hook loaded:",
			!!hook,
			"has.on:",
			typeof hook?.on,
			"has.start:",
			typeof hook?.start,
		);
		if (!isCursorCaptureActive) {
			return;
		}

		if (!hook || typeof hook.on !== "function" || typeof hook.start !== "function") {
			console.log("[CursorTelemetry] hook unusable — aborting interaction capture");
			return;
		}

		const onMouseMove = (event: HookMouseEvent) => {
			if (process.platform !== "linux" || !isCursorCaptureActive || isCursorCapturePaused()) {
				return;
			}

			const point = getHookCursorScreenPoint(event);
			if (!point) {
				return;
			}

			setLinuxCursorScreenPoint({ x: point.x, y: point.y, updatedAt: Date.now() });
		};

		hook.on("keydown", onKeyDown);
		hook.on("keyup", onKeyUp);
		hook.on("mousedown", onMouseDown);
		hook.on("mouseup", onMouseUp);
		if (process.platform === "linux") {
			hook.on("mousemove", onMouseMove);
		}

		setInteractionCaptureCleanup(() => {
			try {
				if (typeof hook.off === "function") {
					hook.off("keydown", onKeyDown);
					hook.off("keyup", onKeyUp);
					hook.off("mousedown", onMouseDown);
					hook.off("mouseup", onMouseUp);
					if (process.platform === "linux") {
						hook.off("mousemove", onMouseMove);
					}
				} else if (typeof hook.removeListener === "function") {
					hook.removeListener("keydown", onKeyDown);
					hook.removeListener("keyup", onKeyUp);
					hook.removeListener("mousedown", onMouseDown);
					hook.removeListener("mouseup", onMouseUp);
					if (process.platform === "linux") {
						hook.removeListener("mousemove", onMouseMove);
					}
				}
			} catch {
				// ignore listener cleanup errors
			}

			try {
				if (typeof hook.stop === "function") {
					hook.stop();
				}
			} catch {
				// ignore hook shutdown errors
			}
		});

		hook.start();
	} catch (error) {
		if (!hasLoggedInteractionHookFailure) {
			setHasLoggedInteractionHookFailure(true);
			console.warn("[CursorTelemetry] Global interaction capture unavailable:", error);
		}
	}
}
