import type { HookMouseEvent } from "../types";
type Point = { cx: number; cy: number };
/** Stores timing and a clicked focus only. Never stores key codes or text. */
export class TypingCapture {
	private anchor: Point | null = null;
	private caret: Point | null | undefined;
	private lastTypingAtMs = -Infinity;
	private lastTimeMs = -Infinity;
	reset() {
		this.anchor = null;
		this.lastTypingAtMs = -Infinity;
		this.lastTimeMs = -Infinity;
	}
	click(point: Point | null) {
		this.anchor = point;
		this.lastTypingAtMs = -Infinity;
		this.lastTimeMs = -Infinity;
	}
	updateCaret(caret: Point | null | undefined, timeMs: number): Point | null {
		if (caret === null || (caret === undefined && this.caret !== undefined)) this.reset();
		this.caret = caret;
		return caret && timeMs < this.lastTypingAtMs + 1500 ? caret : null;
	}
	isCaretOutsideCapture(): boolean {
		return this.caret === null;
	}
	key(event: HookMouseEvent, timeMs: number): Point | null {
		const code = event.keycode;
		if (event.altKey || event.metaKey || code === 15 || code === 1) {
			this.reset();
			return null;
		}
		if (typeof code !== "number") return null;
		const isTypingKey =
			(code >= 2 && code <= 14) ||
			(code >= 16 && code <= 28) ||
			(code >= 30 && code <= 53) ||
			code === 57 ||
			(code >= 71 && code <= 83) ||
			code === 3667;
		const isNavigationKey = [3655, 3657, 3663, 3665, 57416, 57419, 57421, 57424].includes(code);
		const focus = this.caret === undefined ? this.anchor : this.caret;
		const isPaste = event.ctrlKey && code === 47 && !event.shiftKey;
		const updatesCaret = this.caret && (isNavigationKey || isPaste);
		if ((!updatesCaret && (!isTypingKey || event.ctrlKey)) || !focus) return null;
		this.lastTypingAtMs = timeMs;
		if (timeMs - this.lastTimeMs < 100) return null;
		this.lastTimeMs = timeMs;
		return { ...focus };
	}
}
