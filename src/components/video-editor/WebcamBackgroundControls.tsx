import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { ChoiceGroup, ChoiceItem } from "@/components/ui/choice-group";
import { ColorControl } from "@/components/ui/color-picker";
import { toast } from "@/components/ui/toast";
import { useScopedT } from "@/contexts/I18nContext";
import {
	DEFAULT_WEBCAM_BACKGROUND_COLOR,
	MAX_WEBCAM_BACKGROUND_IMAGE_BYTES,
	normalizeWebcamBackground,
} from "@/lib/webcam/backgroundSettings";
import type { WebcamBackgroundMode, WebcamBackgroundSettings } from "./types";

export function WebcamBackgroundControls({
	value,
	onChange,
}: {
	value?: WebcamBackgroundSettings;
	onChange: (settings: WebcamBackgroundSettings | undefined) => void;
}) {
	const t = useScopedT("settings");
	const imageInput = useRef<HTMLInputElement | null>(null);
	const imageReader = useRef<FileReader | null>(null);
	const mode = value?.mode ?? "original";
	const choices: { mode: WebcamBackgroundMode; label: string }[] = [
		{ mode: "original", label: t("effects.webcamBackgroundOriginal", "原背景") },
		{ mode: "transparent", label: t("effects.webcamBackgroundTransparent", "去除") },
		{ mode: "blur", label: t("effects.webcamBackgroundBlur", "模糊") },
		{ mode: "color", label: t("effects.webcamBackgroundColor", "纯色") },
		{ mode: "image", label: t("effects.webcamBackgroundImage", "图片") },
	];
	const label = t("effects.webcamBackground", "人像背景");
	const imageError = () =>
		toast.error(
			t("effects.webcamBackgroundImageError", "请选择 4 MB 以内的 PNG、JPEG 或 WebP 图片"),
		);

	function selectMode(next: WebcamBackgroundMode) {
		imageReader.current?.abort();
		imageReader.current = null;
		if (next === "image" && !value?.image) {
			imageInput.current?.click();
			return;
		}
		onChange(normalizeWebcamBackground({ ...value, mode: next }));
	}

	function loadImage(file: File) {
		if (
			!/^image\/(?:png|jpeg|webp)$/.test(file.type) ||
			file.size > MAX_WEBCAM_BACKGROUND_IMAGE_BYTES
		) {
			imageError();
			return;
		}
		imageReader.current?.abort();
		const reader = new FileReader();
		imageReader.current = reader;
		reader.onload = () => {
			if (typeof reader.result !== "string") return;
			const data = reader.result;
			const image = new Image();
			image.src = data;
			void image.decode().then(() => {
				if (imageReader.current !== reader || !imageInput.current) return;
				const settings = normalizeWebcamBackground({
					...value,
					mode: "image",
					image: data,
				});
				if (settings?.mode === "image") onChange(settings);
				else imageError();
			}, imageError);
		};
		reader.onerror = imageError;
		reader.readAsDataURL(file);
	}

	return (
		<div className="space-y-2">
			<div className="text-xs font-medium text-foreground">{label}</div>
			<ChoiceGroup
				aria-label={label}
				value={mode}
				onValueChange={(next) => selectMode(next as WebcamBackgroundMode)}
				className="grid grid-cols-3 gap-2"
			>
				{choices.map((choice) => (
					<ChoiceItem
						key={choice.mode}
						value={choice.mode}
						className="min-w-0 px-1 text-xs"
					>
						{choice.label}
					</ChoiceItem>
				))}
			</ChoiceGroup>
			<input
				ref={imageInput}
				type="file"
				accept="image/png,image/jpeg,image/webp"
				hidden
				onChange={(event) => {
					const file = event.currentTarget.files?.[0];
					event.currentTarget.value = "";
					if (file) loadImage(file);
				}}
			/>
			{mode === "color" && (
				<ColorControl
					label={t("effects.webcamBackgroundColor", "纯色")}
					value={value?.color ?? DEFAULT_WEBCAM_BACKGROUND_COLOR}
					onChange={(color) => {
						onChange(normalizeWebcamBackground({ ...value, mode: "color", color }));
					}}
				/>
			)}
			{mode === "image" && (
				<Button
					variant="outline"
					size="sm"
					className="w-full"
					onClick={() => imageInput.current?.click()}
				>
					{t("effects.webcamBackgroundChooseImage", "更换图片")}
				</Button>
			)}
		</div>
	);
}
