import { type RefObject, useEffect, useState } from "react";
import type { WebcamBackgroundSettings } from "../types";
import type { WebcamBackgroundRenderer } from "@/lib/webcam/backgroundRenderer";

export function useWebcamBackgroundPreview(
	videoRef: RefObject<HTMLVideoElement | null>,
	canvasRef: RefObject<HTMLCanvasElement | null>,
	settings: WebcamBackgroundSettings | undefined,
	source: string | null | undefined,
	enabled: boolean,
	mirror: boolean,
) {
	const active = Boolean(source && enabled && settings && settings.mode !== "original");
	const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

	useEffect(() => {
		const video = videoRef.current;
		const canvas = canvasRef.current;
		if (!active || !video || !canvas) return;
		let disposed = false;
		let renderer: WebcamBackgroundRenderer | null = null;
		let callbackId: number | undefined;
		let animationId: number | undefined;
		let presented = false;
		let failed = false;
		canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
		setStatus("loading");

		function draw(mediaTime?: number) {
			if (
				!renderer ||
				!video ||
				disposed ||
				failed ||
				video.seeking ||
				video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
				!video.videoWidth ||
				!video.videoHeight
			)
				return;
			try {
				renderer.render(
					video,
					video.videoWidth,
					video.videoHeight,
					mediaTime ?? video.currentTime,
				);
				if (!presented) {
					presented = true;
					setStatus("ready");
				}
			} catch (error) {
				failed = true;
				console.warn("Webcam background preview failed:", error);
				setStatus("error");
			}
		}

		function schedule() {
			if (disposed || !video || failed) return;
			if (typeof video.requestVideoFrameCallback === "function") {
				callbackId = video.requestVideoFrameCallback((_now, frame) => {
					draw(frame.mediaTime);
					schedule();
				});
			} else {
				animationId = requestAnimationFrame(() => {
					if (video && !video.paused) draw();
					schedule();
				});
			}
		}

		const drawCurrent = () => draw();
		video.addEventListener("loadeddata", drawCurrent);
		video.addEventListener("seeked", drawCurrent);
		void import("@/lib/webcam/backgroundRenderer")
			.then(({ createWebcamBackgroundRenderer }) =>
				createWebcamBackgroundRenderer(settings, mirror, canvas),
			)
			.then((next) => {
				if (disposed) return;
				renderer = next;
				draw();
				schedule();
			})
			.catch((error) => {
				if (disposed) return;
				console.warn("Cannot initialize webcam background preview:", error);
				setStatus("error");
			});

		return () => {
			disposed = true;
			video.removeEventListener("loadeddata", drawCurrent);
			video.removeEventListener("seeked", drawCurrent);
			if (callbackId !== undefined) video.cancelVideoFrameCallback(callbackId);
			if (animationId !== undefined) cancelAnimationFrame(animationId);
		};
	}, [active, canvasRef, mirror, settings, source, videoRef]);

	return { active, status };
}
