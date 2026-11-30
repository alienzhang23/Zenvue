import type { AnnotationRegion } from "../types";

/** Return whether an annotation is composited at the supplied media timestamp. */
export function isAnnotationActiveAtTime(
	annotation: Pick<AnnotationRegion, "startMs" | "endMs" | "hidden">,
	timeMs: number,
): boolean {
	return (
		!annotation.hidden &&
		Number.isFinite(annotation.startMs) &&
		Number.isFinite(annotation.endMs) &&
		timeMs >= annotation.startMs &&
		timeMs <= annotation.endMs
	);
}

export const DEFAULT_SPOTLIGHT_OPACITY = 65;
export const DEFAULT_SPOTLIGHT_FADE_MS = 250;

export function getSpotlightOpacity(annotation: AnnotationRegion, timeMs: number): number {
	if (!isAnnotationActiveAtTime(annotation, timeMs)) return 0;
	const opacity = (annotation.spotlightOpacity ?? DEFAULT_SPOTLIGHT_OPACITY) / 100;
	const fade = Math.min(
		annotation.spotlightFadeMs ?? DEFAULT_SPOTLIGHT_FADE_MS,
		(annotation.endMs - annotation.startMs) / 2,
	);
	if (fade <= 0) return opacity;
	return (
		opacity *
		Math.min(1, (timeMs - annotation.startMs) / fade, (annotation.endMs - timeMs) / fade)
	);
}
