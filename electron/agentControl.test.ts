import { afterAll, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
	write: vi.fn(),
	quit: undefined as undefined | (() => void),
	run: vi.fn(async (name: string) =>
		name === "get-cursor-telemetry"
			? { samples: [{ timeMs: 0, cx: 0.3, cy: 0.4, interactionType: "click" }] }
			: name.includes("stop-native") || name.includes("mux-native")
				? { path: "C:/recording.mp4" }
				: { success: true },
	),
}));
vi.mock("electron", () => ({
	app: {
		on: (_: string, fn: () => void) => {
			mocks.quit = fn;
		},
	},
	screen: {
		getAllDisplays: () => [{ id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 } }],
	},
}));
vi.mock("./appPaths", () => ({ USER_DATA_PATH: "C:/profile" }));
vi.mock("./ipc/project/manager", () => ({ rememberRecentProject: vi.fn() }));
vi.mock("node:fs/promises", () => ({
	default: {
		writeFile: mocks.write,
		readFile: vi.fn(
			async () =>
				[...mocks.write.mock.calls]
					.reverse()
					.find((c) => String(c[0]).endsWith(".tmp"))![1],
		),
		rename: vi.fn(),
		unlink: vi.fn(async () => {}),
		stat: vi.fn(async () => ({ size: 100 })),
	},
}));
vi.mock("./recordingCommands", () => ({ runRecordingCommand: mocks.run }));
vi.mock("./ipc/state", () => ({
	isCursorCaptureActive: false,
	nativeScreenRecordingActive: false,
	windowsNativeCaptureActive: false,
	setSelectedSource: vi.fn(),
}));
vi.mock("./ipc/register/sources", () => ({
	getDesktopSources: vi.fn(async () => [{ id: "screen:1:0", name: "Screen", display_id: "1" }]),
	broadcastSelectedSourceChange: vi.fn(),
}));
import { startAgentControl, requestAgentRecordingStop } from "./agentControl";
import { normalizeProjectEditor } from "../src/components/video-editor/projectPersistence";
afterAll(() => {
	mocks.quit?.();
	process.argv = process.argv.filter((a) => a !== "--agent-control");
});
it("requires opt-in and authentication, validates commands, saves editable captions and routes manual stop", async () => {
	await startAgentControl();
	expect(mocks.write).not.toHaveBeenCalled();
	process.argv.push("--agent-control");
	await startAgentControl();
	const descriptor = JSON.parse(mocks.write.mock.calls[0][1]);
	const call = async (command: string, params = {}) =>
		(
			await fetch(descriptor.url, {
				method: "POST",
				headers: { Authorization: `Bearer ${descriptor.token}` },
				body: JSON.stringify({ command, ...params }),
			})
		).json();
	expect((await fetch(descriptor.url, { method: "POST" })).status).toBe(403);
	expect((await call("arbitrary-ipc")).ok).toBe(false);
	expect((await call("start")).ok).toBe(false);
	await call("select", { sourceId: "screen:1:0" });
	expect((await call("start", { maxDurationMs: -1 })).ok).toBe(false);
	expect((await call("start", { autoZoom: "yes" })).ok).toBe(false);
	expect((await call("start")).state).toBe("recording");
	expect((await call("start")).ok).toBe(false);
	await call("mark", { text: "Open settings" });
	expect((await call("pause")).state).toBe("paused");
	expect((await call("mark", { text: "no" })).ok).toBe(false);
	expect((await call("resume")).state).toBe("recording");
	const saved = await call("stop");
	expect(saved.state).toBe("saved");
	expect(saved.projectPath).toBe("C:/recording.recordly");
	expect((await import("./ipc/project/manager")).rememberRecentProject).toHaveBeenCalledWith(
		saved.projectPath,
	);
	const project = JSON.parse(
		mocks.write.mock.calls.find((c) => String(c[0]).endsWith(".tmp"))![1],
	);
	expect(project.editor.autoCaptions[0].text).toBe("Open settings");
	expect(project.editor.zoomRegions.length).toBeGreaterThan(0);
	expect(saved.autoZoom.status).toBe("ok");
	expect(saved.videoKind).toBe("raw");
	const regenerated = await call("auto-zoom");
	expect(regenerated.autoZoom.generatedCount).toBe(saved.autoZoom.generatedCount);
	await call("start", { autoZoom: false });
	expect((await call("stop")).autoZoom.status).toBe("disabled");
	expect(requestAgentRecordingStop()).toBe(false);
	await call("start");
	expect(requestAgentRecordingStop()).toBe(true);
	await vi.waitFor(async () => expect((await call("status")).state).toBe("saved"));

	let clock = 100000;
	const dateNow = vi.spyOn(Date, "now").mockImplementation(() => clock);
	try {
		expect((await call("status")).capabilities).toContain("zoom");
		expect((await call("zoom", { id: "idle" })).ok).toBe(false);
		await call("start", { autoZoom: false });
		clock += 1000;
		const params = {
			id: "click-1",
			focus: { cx: 0.25, cy: 0.3 },
			startMs: 500,
			durationMs: 2400,
			depth: 3,
		};
		const authored = await call("zoom", params);
		expect(authored.ok).toBe(true);
		expect(authored.zoomRegion).toMatchObject({
			startMs: 500,
			endMs: 2900,
			mode: "manual",
			depth: 3,
		});
		clock += 500;
		expect((await call("zoom", params)).zoomRegions).toHaveLength(1);
		expect((await call("zoom", { ...params, depth: 4 })).ok).toBe(false);
		expect((await call("zoom", { ...params, id: "overlap" })).ok).toBe(false);
		expect((await call("zoom", { ...params, id: "future", startMs: 2000 })).ok).toBe(false);
		expect(
			(await call("zoom", { ...params, id: "bad-focus", focus: { cx: 2, cy: 0 } })).ok,
		).toBe(false);
		expect((await call("zoom", { ...params, id: "bad-depth", depth: 7 })).ok).toBe(false);
		expect((await call("zoom", { ...params, id: "bad-duration", durationMs: 0 })).ok).toBe(
			false,
		);
		await call("pause");
		clock += 5000;
		expect((await call("zoom", { ...params, id: "paused" })).ok).toBe(false);
		await call("resume");
		clock += 500;
		const zoomSaved = await call("stop");
		expect(zoomSaved.explicitZoom.count).toBe(1);
		expect(zoomSaved.autoZoom.status).toBe("disabled");
		expect(zoomSaved.zoomRegions[0].endMs).toBe(2000);
		const zoomProject = JSON.parse(
			[...mocks.write.mock.calls].reverse().find((c) => String(c[0]).endsWith(".tmp"))![1],
		);
		expect(zoomProject.editor.zoomRegions).toEqual(zoomSaved.zoomRegions);
		const loadedEditor = normalizeProjectEditor(zoomProject.editor);
		expect(loadedEditor.clipRegions).toHaveLength(1);
		expect(loadedEditor.clipRegions[0]).toMatchObject({ startMs: 0, endMs: 2000, speed: 1 });
		expect(loadedEditor.zoomRegions).toEqual(zoomSaved.zoomRegions);
		const rebuilt = await call("auto-zoom");
		expect(rebuilt.zoomRegions).toEqual(zoomSaved.zoomRegions);
		const rebuiltProject = JSON.parse(
			[...mocks.write.mock.calls].reverse().find((c) => String(c[0]).endsWith(".tmp"))![1],
		);
		expect(rebuiltProject.editor.zoomRegions).toContainEqual(zoomSaved.zoomRegions[0]);
		await call("start", { autoZoom: false });
		expect((await call("status")).zoomRegions).toEqual([]);
		clock += 1000;
		expect(
			(await call("zoom", { id: "click-1", focus: { cx: 0.6, cy: 0.7 } })).zoomRegion.startMs,
		).toBe(500);
		await call("stop");
	} finally {
		dateNow.mockRestore();
	}
});
