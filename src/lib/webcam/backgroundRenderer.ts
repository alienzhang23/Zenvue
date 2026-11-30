import type { WebcamBackgroundSettings } from "@/components/video-editor/types";
import type { ImageSegmenter } from "@mediapipe/tasks-vision";
import { DEFAULT_WEBCAM_BACKGROUND_COLOR } from "./backgroundSettings";
import modelUrl from "../../assets/models/selfie-segmenter.tflite?url";
import simdLoader from "../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url";
import simdBinary from "../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url";
import fallbackLoader from "../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.js?url";
import fallbackBinary from "../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.wasm?url";

export interface WebcamBackgroundRenderer {
	render(
		source: CanvasImageSource,
		width: number,
		height: number,
		frameKey?: number,
	): HTMLCanvasElement;
}

let segmenterPromise: Promise<ImageSegmenter> | undefined;

function getSegmenter() {
	// Preview and export run synchronous IMAGE requests on the same renderer thread.
	segmenterPromise ??= (async () => {
		const { ImageSegmenter, FilesetResolver } = await import("@mediapipe/tasks-vision");
		const simd = await FilesetResolver.isSimdSupported();
		return await ImageSegmenter.createFromOptions(
			{
				wasmLoaderPath: simd ? simdLoader : fallbackLoader,
				wasmBinaryPath: simd ? simdBinary : fallbackBinary,
			},
			{
				baseOptions: { modelAssetPath: modelUrl, delegate: "CPU" },
				runningMode: "IMAGE",
				outputConfidenceMasks: true,
				outputCategoryMask: false,
			},
		);
	})().catch((error) => {
		segmenterPromise = undefined;
		throw error;
	});
	return segmenterPromise;
}

function createCanvas(canvas = document.createElement("canvas")) {
	const context = canvas.getContext("2d");
	if (!context) throw new Error("Cannot create a webcam compositor canvas.");
	return { canvas, context };
}

function loadBackgroundImage(url: string) {
	const image = new Image();
	image.src = url;
	return image.decode().then(() => image);
}

export function writePersonMaskAlpha(confidence: Float32Array, pixels: Uint8ClampedArray) {
	for (let index = 0; index < confidence.length; index++) {
		const alpha = Math.min(1, Math.max(0, (confidence[index] - 0.25) / 0.5));
		pixels[index * 4 + 3] = Math.round(alpha * alpha * (3 - 2 * alpha) * 255);
	}
}

export async function createWebcamBackgroundRenderer(
	settings: WebcamBackgroundSettings | undefined,
	mirror: boolean,
	target?: HTMLCanvasElement,
): Promise<WebcamBackgroundRenderer | null> {
	if (!settings || settings.mode === "original") return null;
	const replacementImage =
		settings.mode === "image" && settings.image
			? await loadBackgroundImage(settings.image)
			: null;
	const input = createCanvas();
	const mask = createCanvas();
	const output = createCanvas(target);
	const segmenter = await getSegmenter();
	const foregroundIndex = segmenter
		.getLabels()
		.findIndex((label) => /person|selfie|human|foreground/i.test(label));
	let maskPixels: ImageData | null = null;
	let lastKey: number | undefined;

	return {
		render(source, width, height, frameKey) {
			if (
				frameKey !== undefined &&
				frameKey === lastKey &&
				output.canvas.width === width &&
				output.canvas.height === height
			) {
				return output.canvas;
			}
			const scale = Math.min(1, 256 / Math.max(width, height));
			const inputWidth = Math.max(1, Math.round(width * scale));
			const inputHeight = Math.max(1, Math.round(height * scale));
			if (input.canvas.width !== inputWidth || input.canvas.height !== inputHeight) {
				input.canvas.width = inputWidth;
				input.canvas.height = inputHeight;
			}
			input.context.drawImage(source, 0, 0, inputWidth, inputHeight);
			segmenter.segment(input.canvas, ({ confidenceMasks }) => {
				const personMask =
					confidenceMasks?.[
						foregroundIndex >= 0 ? foregroundIndex : confidenceMasks.length > 1 ? 1 : 0
					];
				if (!personMask) throw new Error("The webcam model did not return a person mask.");
				if (
					!maskPixels ||
					mask.canvas.width !== personMask.width ||
					mask.canvas.height !== personMask.height
				) {
					mask.canvas.width = personMask.width;
					mask.canvas.height = personMask.height;
					maskPixels = mask.context.createImageData(personMask.width, personMask.height);
				}
				writePersonMaskAlpha(personMask.getAsFloat32Array(), maskPixels.data);
				mask.context.putImageData(maskPixels, 0, 0);
			});
			if (output.canvas.width !== width || output.canvas.height !== height) {
				output.canvas.width = width;
				output.canvas.height = height;
			}
			const context = output.context;
			context.clearRect(0, 0, width, height);
			context.drawImage(source, 0, 0, width, height);
			context.save();
			context.globalCompositeOperation = "destination-in";
			context.drawImage(mask.canvas, 0, 0, width, height);
			context.globalCompositeOperation = "destination-over";
			if (settings.mode === "color") {
				context.fillStyle = settings.color ?? DEFAULT_WEBCAM_BACKGROUND_COLOR;
				context.fillRect(0, 0, width, height);
			} else if (settings.mode === "blur") {
				const blur = Math.max(4, Math.round(width / 70));
				const padding = blur * 3;
				context.filter = `blur(${blur}px)`;
				context.drawImage(
					source,
					-padding,
					-padding,
					width + 2 * padding,
					height + 2 * padding,
				);
			} else if (replacementImage) {
				const cover = Math.max(
					width / replacementImage.naturalWidth,
					height / replacementImage.naturalHeight,
				);
				const imageWidth = replacementImage.naturalWidth * cover;
				const imageHeight = replacementImage.naturalHeight * cover;
				if (mirror) {
					context.translate(width, 0);
					context.scale(-1, 1);
				}
				context.drawImage(
					replacementImage,
					(width - imageWidth) / 2,
					(height - imageHeight) / 2,
					imageWidth,
					imageHeight,
				);
			}
			context.restore();
			lastKey = frameKey;
			return output.canvas;
		},
	};
}
