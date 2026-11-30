import { afterEach, expect, it, vi } from "vitest";
import { createWebcamBackgroundRenderer, writePersonMaskAlpha } from "./backgroundRenderer";

const model = vi.hoisted(() => {
	const segment = vi.fn((_input, callback) =>
		callback({
			confidenceMasks: [
				{
					width: 2,
					height: 1,
					getAsFloat32Array: () => Float32Array.of(0, 1),
				},
			],
		}),
	);
	return { segment, create: vi.fn(async () => ({ segment, getLabels: () => ["selfie"] })) };
});

vi.mock("@mediapipe/tasks-vision", () => ({
	FilesetResolver: { isSimdSupported: async () => true },
	ImageSegmenter: { createFromOptions: model.create },
}));

function mockCanvas() {
	const context = {
		clearRect: vi.fn(),
		drawImage: vi.fn(),
		save: vi.fn(),
		restore: vi.fn(),
		fillRect: vi.fn(),
		putImageData: vi.fn(),
		createImageData: (width: number, height: number) => ({
			data: new Uint8ClampedArray(width * height * 4),
		}),
	};
	return { width: 0, height: 0, getContext: () => context, context };
}

afterEach(() => vi.unstubAllGlobals());

it("shapes confidence into transparent, feathered and opaque pixels", () => {
	const pixels = new Uint8ClampedArray(12);
	writePersonMaskAlpha(Float32Array.of(0.1, 0.5, 0.9), pixels);
	expect([pixels[3], pixels[7], pixels[11]]).toEqual([0, 128, 255]);
});

it("uses one local model and composites only once per presented frame", async () => {
	vi.stubGlobal("document", { createElement: vi.fn(mockCanvas) });
	const target = mockCanvas();
	const source = {} as CanvasImageSource;
	const renderer = await createWebcamBackgroundRenderer(
		{ mode: "color", color: "#123456" },
		false,
		target as unknown as HTMLCanvasElement,
	);
	await createWebcamBackgroundRenderer({ mode: "transparent" }, false);
	expect(model.create).toHaveBeenCalledTimes(1);
	expect(renderer?.render(source, 1280, 720, 1)).toBe(target);
	renderer?.render(source, 1280, 720, 1);
	expect(model.segment).toHaveBeenCalledTimes(1);
	expect(target.context.drawImage).toHaveBeenCalledTimes(2);
	expect(target.context.fillRect).toHaveBeenCalledWith(0, 0, 1280, 720);
	renderer?.render(source, 1280, 720, 2);
	expect(model.segment).toHaveBeenCalledTimes(2);
});
