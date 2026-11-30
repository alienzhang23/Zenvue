import { expect, it } from "vitest";
import { normalizeProjectEditor } from "@/components/video-editor/projectPersistence";
import { normalizeEditorPreferences } from "@/components/video-editor/editorPreferences";
import { DEFAULT_WEBCAM_OVERLAY } from "@/components/video-editor/types";
import { normalizeWebcamBackground } from "./backgroundSettings";

it("leaves legacy projects unchanged and validates replacement assets", () => {
	expect(normalizeWebcamBackground(undefined)).toBeUndefined();
	expect(
		normalizeWebcamBackground({ mode: "image", image: "https://example.com/image.png" }),
	).toBeUndefined();
	expect(
		normalizeWebcamBackground({ mode: "image", image: "data:image/svg+xml;base64,AAAA" }),
	).toBeUndefined();
	expect(normalizeWebcamBackground({ mode: "color", color: "invalid" })).toEqual({
		mode: "color",
	});
});

it("keeps the original webcam and stores the replacement image with the project", () => {
	const background = { mode: "image", image: "data:image/png;base64,AAAA" } as const;
	const webcam = { ...DEFAULT_WEBCAM_OVERLAY, sourcePath: "/recording.webcam.mp4", background };
	expect(normalizeProjectEditor({ webcam }).webcam).toMatchObject({
		sourcePath: webcam.sourcePath,
		background,
	});
	expect(normalizeEditorPreferences({ webcam }).webcam.background?.image).toBeUndefined();
});
