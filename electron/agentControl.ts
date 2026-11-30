import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { app, screen } from "electron";
import { normalizeCapturePick } from "./ipc/sourceArea";
import { USER_DATA_PATH } from "./appPaths";
import { runRecordingCommand as run } from "./recordingCommands";
import { getDesktopSources, broadcastSelectedSourceChange } from "./ipc/register/sources";
import {
	isCursorCaptureActive,
	nativeScreenRecordingActive,
	windowsNativeCaptureActive,
	setSelectedSource,
} from "./ipc/state";
import type { SelectedSource } from "./ipc/types";
import { buildAgentAutoZoom } from "./agentAutoZoom";
import { rememberRecentProject } from "./ipc/project/manager";
import { buildShortcutAnnotations } from "../src/components/video-editor/recordedShortcuts";
import {
	trimsToClips,
	type ZoomDepth,
	type ZoomRegion,
} from "../src/components/video-editor/types";

let stopAgent: (() => void) | null = null;
export function requestAgentRecordingStop() {
	if (!stopAgent) return false;
	stopAgent();
	return true;
}

/** Explicit opt-in, authenticated loopback protocol. Never accepts arbitrary IPC names. */
export async function startAgentControl() {
	if (!process.argv.includes("--agent-control")) return;
	const token = randomBytes(32).toString("hex");
	let state = "idle";
	let source: SelectedSource | undefined;
	let started = 0,
		elapsed = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let result: Record<string, unknown> = {};
	let autoZoomEnabled = true;
	let savedProjectPath: string | undefined;
	let savedVideoPath: string | undefined;
	let authoredZooms: ZoomRegion[] = [];
	const zoomRequests = new Map<string, string>();
	const applyAutoZoom = async (existing: ZoomRegion[] = []) => {
		if (!autoZoomEnabled)
			return { zoomRegions: existing, status: "disabled", generatedCount: 0 };
		try {
			const telemetry = await run("get-cursor-telemetry", savedVideoPath);
			return buildAgentAutoZoom(telemetry.samples ?? [], elapsed, existing);
		} catch (error) {
			return {
				zoomRegions: existing,
				status: "failed",
				generatedCount: 0,
				warning: String(error),
			};
		}
	};
	let markers: { id: string; text: string; startMs: number; endMs: number }[] = [];
	let queue = Promise.resolve<unknown>(undefined);
	const duration = () => elapsed + (state === "recording" ? Date.now() - started : 0);
	const snapshot = () => ({
		state,
		source,
		durationMs: duration(),
		markers,
		capabilities: ["zoom"],
		zoomRegions: authoredZooms,
		...result,
	});
	const finish = async () => {
		if (!["recording", "paused"].includes(state)) throw new Error("No agent recording active");
		elapsed = duration();
		state = "finalizing";
		clearTimeout(timer);
		try {
			let saved = await run("stop-native-screen-recording");
			if (process.platform === "win32")
				saved = await run("mux-native-windows-recording", elapsed);
			const videoPath = saved.path as string;
			if (!videoPath || !(await fs.stat(videoPath)).size) throw new Error("Video not saved");
			const projectPath = videoPath.replace(/\.[^.]+$/, ".recordly");
			savedVideoPath = videoPath;
			savedProjectPath = projectPath;
			authoredZooms = authoredZooms
				.map((region) => ({ ...region, endMs: Math.min(region.endMs, elapsed) }))
				.filter((region) => region.endMs > region.startMs);
			const zoom = await applyAutoZoom(authoredZooms);
			const telemetry = await run("get-cursor-telemetry", videoPath).catch(() => null);
			const cues = markers.map((m, i) => ({
				...m,
				endMs: Math.min(elapsed, markers[i + 1]?.startMs ?? m.startMs + 2000),
			}));
			const project = {
				version: 2,
				videoPath,
				editor: {
					autoCaptions: cues,
					zoomRegions: zoom.zoomRegions,
					annotationRegions: buildShortcutAnnotations(telemetry?.samples ?? [], elapsed),
					clipRegions: trimsToClips([], Math.max(1, elapsed)),
				},
				agentRecording: { durationMs: elapsed, markers },
			};
			await fs.writeFile(projectPath + ".tmp", JSON.stringify(project, null, 2));
			await fs.rename(projectPath + ".tmp", projectPath);
			await rememberRecentProject(projectPath);
			result = {
				projectPath,
				videoPath,
				explicitZoom: { status: "ok", count: authoredZooms.length },
				autoZoom: {
					status: zoom.status,
					generatedCount: zoom.generatedCount,
					...("warning" in zoom ? { warning: zoom.warning } : {}),
				},
				videoKind: "raw",
				effectsInProject: true,
			};
			state = "saved";
		} catch (error) {
			state = "failed";
			result = { error: String(error) };
			throw error;
		} finally {
			stopAgent = null;
			await run("set-recording-state", false);
		}
		return snapshot();
	};
	const dispatch = async (input: Record<string, unknown>) => {
		switch (input.command) {
			case "status":
				return snapshot();
			case "sources":
				return {
					sources: await getDesktopSources({
						types: ["screen", "window"],
						thumbnailSize: { width: 0, height: 0 },
					}),
				};
			case "select": {
				if (["preparing", "recording", "paused", "finalizing"].includes(state))
					throw new Error("Recording active");
				source = (await getDesktopSources({ types: ["screen", "window"] })).find(
					(s) => s.id === input.sourceId,
				);
				if (!source) throw new Error("Unknown sourceId; list sources first");
				if (input.area !== undefined) {
					if (
						!source.id?.startsWith("screen:") ||
						!input.area ||
						typeof input.area !== "object"
					)
						throw new Error("Area requires a screen source");
					const pick = normalizeCapturePick(
						{
							...input.area,
							kind: "area",
							displayId: Number(source.display_id),
							record: false,
						},
						screen.getAllDisplays(),
						[],
					);
					if (!pick || pick.kind !== "area") throw new Error("Invalid area");
					source = {
						...source,
						id: `area:${source.display_id}`,
						sourceType: "area",
						area: { x: pick.x, y: pick.y, width: pick.width, height: pick.height },
					};
				}
				setSelectedSource(source);
				broadcastSelectedSourceChange();
				return snapshot();
			}
			case "start": {
				if (!source) throw new Error("Select a source first");
				if (
					isCursorCaptureActive ||
					nativeScreenRecordingActive ||
					windowsNativeCaptureActive ||
					["preparing", "recording", "paused", "finalizing"].includes(state)
				)
					throw new Error("Recording already active");
				const maxDurationMs = input.maxDurationMs ?? 600000;
				if (
					typeof maxDurationMs !== "number" ||
					!Number.isInteger(maxDurationMs) ||
					maxDurationMs < 1000 ||
					maxDurationMs > 3600000
				)
					throw new Error("maxDurationMs must be 1000..3600000");
				if (input.systemAudio !== undefined && typeof input.systemAudio !== "boolean")
					throw new Error("systemAudio must be boolean");
				if (input.autoZoom !== undefined && typeof input.autoZoom !== "boolean")
					throw new Error("autoZoom must be boolean");
				autoZoomEnabled = input.autoZoom !== false;
				savedProjectPath = undefined;
				savedVideoPath = undefined;
				state = "preparing";
				result = {};
				elapsed = 0;
				markers = [];
				authoredZooms = [];
				zoomRequests.clear();
				try {
					await run("start-native-screen-recording", source, {
						capturesSystemAudio: input.systemAudio === true,
						capturesMicrophone: false,
					});
					await run("set-recording-state", true);
					started = Date.now();
					state = "recording";
					stopAgent = () => {
						queue = queue.then(finish).catch((error) => {
							result = { error: String(error) };
						});
					};
					timer = setTimeout(() => stopAgent?.(), maxDurationMs);
				} catch (error) {
					state = "failed";
					result = { error: String(error) };
					throw error;
				}
				return snapshot();
			}
			case "pause":
				if (state !== "recording") throw new Error("Not recording");
				await run("pause-native-screen-recording");
				elapsed = duration();
				state = "paused";
				await run("pause-cursor-capture", Date.now());
				return snapshot();
			case "resume":
				if (state !== "paused") throw new Error("Not paused");
				await run("resume-native-screen-recording");
				started = Date.now();
				state = "recording";
				await run("resume-cursor-capture", Date.now());
				return snapshot();
			case "mark": {
				if (state !== "recording") throw new Error("Not recording");
				if (
					typeof input.text !== "string" ||
					!input.text.trim() ||
					input.text.length > 500 ||
					markers.length >= 10000
				)
					throw new Error("Invalid marker text or marker limit reached");
				const ms = duration();
				markers.push({
					id: `agent-${markers.length + 1}`,
					text: input.text,
					startMs: ms,
					endMs: ms + 2000,
				});
				return snapshot();
			}
			case "zoom": {
				if (state !== "recording") throw new Error("Not recording");
				if (typeof input.id !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(input.id))
					throw new Error(
						"zoom id must be 1..64 letters, digits, underscores or hyphens",
					);
				const focus = input.focus as { cx?: unknown; cy?: unknown } | undefined;
				if (
					!focus ||
					![focus.cx, focus.cy].every(
						(value) =>
							typeof value === "number" &&
							Number.isFinite(value) &&
							value >= 0 &&
							value <= 1,
					)
				)
					throw new Error("focus.cx and focus.cy must be finite numbers in 0..1");
				const depth = input.depth ?? 3;
				const durationMs = input.durationMs ?? 2400;
				const leadInMs = input.leadInMs ?? 500;
				if (typeof depth !== "number" || !Number.isInteger(depth) || depth < 1 || depth > 6)
					throw new Error("depth must be an integer in 1..6");
				if (
					typeof durationMs !== "number" ||
					!Number.isInteger(durationMs) ||
					durationMs < 100 ||
					durationMs > 60000
				)
					throw new Error("durationMs must be an integer in 100..60000");
				if (
					typeof leadInMs !== "number" ||
					!Number.isInteger(leadInMs) ||
					leadInMs < 0 ||
					leadInMs > 5000
				)
					throw new Error("leadInMs must be an integer in 0..5000");
				const request = JSON.stringify({
					focus: { cx: focus.cx, cy: focus.cy },
					depth,
					durationMs,
					leadInMs,
					startMs: input.startMs,
				});
				const id = `agent-explicit-zoom-${input.id}`;
				if (zoomRequests.has(id)) {
					if (zoomRequests.get(id) !== request)
						throw new Error("zoom id already used with different parameters");
					return {
						...snapshot(),
						zoomRegion: authoredZooms.find((region) => region.id === id),
					};
				}
				if (zoomRequests.size >= 10000) throw new Error("Zoom region limit reached");
				const now = duration();
				const startMs = input.startMs ?? Math.max(0, Math.round(now) - leadInMs);
				if (
					typeof startMs !== "number" ||
					!Number.isInteger(startMs) ||
					startMs < 0 ||
					startMs > now
				)
					throw new Error(
						"startMs must be a recorded integer timestamp in 0..durationMs",
					);
				const region: ZoomRegion = {
					id,
					startMs,
					endMs: startMs + durationMs,
					depth: depth as ZoomDepth,
					focus: { cx: focus.cx as number, cy: focus.cy as number },
					mode: "manual",
				};
				if (
					authoredZooms.some(
						(existing) => startMs < existing.endMs && region.endMs > existing.startMs,
					)
				)
					throw new Error(
						"Zoom overlaps an existing region; shorten it or choose a later startMs",
					);
				authoredZooms.push(region);
				authoredZooms.sort((a, b) => a.startMs - b.startMs);
				zoomRequests.set(id, request);
				return { ...snapshot(), zoomRegion: region };
			}
			case "auto-zoom": {
				if (state !== "saved" || !savedProjectPath || !savedVideoPath)
					throw new Error("Save an agent recording first");
				const project = JSON.parse(await fs.readFile(savedProjectPath, "utf8"));
				if (project.videoPath !== savedVideoPath || !project.editor)
					throw new Error("Saved project source has changed");
				autoZoomEnabled = true;
				const zoom = await applyAutoZoom(project.editor.zoomRegions ?? []);
				if (zoom.status === "failed")
					throw new Error("Auto zoom failed; existing project preserved");
				project.editor.zoomRegions = zoom.zoomRegions;
				await fs.writeFile(savedProjectPath + ".tmp", JSON.stringify(project, null, 2));
				await fs.rename(savedProjectPath + ".tmp", savedProjectPath);
				result.autoZoom = { status: zoom.status, generatedCount: zoom.generatedCount };
				return snapshot();
			}
			case "stop":
				return finish();
			default:
				throw new Error("Unknown command");
		}
	};
	const server = createServer(async (req, res) => {
		res.setHeader("Content-Type", "application/json");
		if (
			req.method !== "POST" ||
			req.url !== "/v1" ||
			req.headers.origin ||
			req.headers.authorization !== `Bearer ${token}`
		) {
			res.writeHead(403);
			res.end('{"error":"Forbidden"}');
			return;
		}
		try {
			let body = "";
			for await (const chunk of req) {
				body += chunk;
				if (Buffer.byteLength(body) > 16384) throw new Error("Request too large");
			}
			const input = JSON.parse(body);
			// Status can observe long start/stop operations without joining the mutation queue.
			const task = () => dispatch(input);
			const pending = input.command === "status" ? task() : queue.then(task);
			if (input.command !== "status") queue = pending.catch(() => undefined);
			res.end(JSON.stringify({ ok: true, ...(await pending) }));
		} catch (error) {
			res.writeHead(400);
			res.end(JSON.stringify({ ok: false, error: String(error), ...snapshot() }));
		}
	});
	server.requestTimeout = 15000;
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const address = server.address();
	if (!address || typeof address === "string") throw new Error("Agent endpoint unavailable");
	const descriptor = path.join(USER_DATA_PATH, "agent-control.json");
	await fs.writeFile(
		descriptor,
		JSON.stringify({ url: `http://127.0.0.1:${address.port}/v1`, token, pid: process.pid }),
		{ mode: 0o600 },
	);
	app.on("will-quit", () => {
		server.close();
		void fs.unlink(descriptor).catch(() => {
			// The descriptor may already have been removed during shutdown.
		});
	});
}
