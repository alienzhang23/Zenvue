import type { WebcamBackgroundSettings } from "@/components/video-editor/types";

export const MAX_WEBCAM_BACKGROUND_IMAGE_BYTES = 4 * 1024 * 1024;
export const DEFAULT_WEBCAM_BACKGROUND_COLOR = "#172033";

export function normalizeWebcamBackground(
	input: Partial<WebcamBackgroundSettings> | null | undefined,
): WebcamBackgroundSettings | undefined {
	if (!input) return undefined;
	const color =
		typeof input.color === "string" && /^#[a-f\d]{6}$/i.test(input.color)
			? input.color
			: undefined;
	const image =
		typeof input.image === "string" &&
		input.image.length <= Math.ceil(MAX_WEBCAM_BACKGROUND_IMAGE_BYTES / 3) * 4 + 32 &&
		/^data:image\/(?:png|jpeg|webp);base64,[a-z\d+/]+=*$/i.test(input.image)
			? input.image
			: undefined;
	const mode =
		input.mode === "transparent" ||
		input.mode === "blur" ||
		input.mode === "color" ||
		(input.mode === "image" && image)
			? input.mode
			: "original";
	return mode !== "original" || color || image
		? { mode, ...(color ? { color } : {}), ...(image ? { image } : {}) }
		: undefined;
}
