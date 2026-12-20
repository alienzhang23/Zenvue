import fs from "node:fs/promises";
import path from "node:path";
import { parseJsonWithByteOrderMark } from "../utils";

export interface RecordingPreferencesPatch {
	microphoneEnabled?: boolean;
	microphoneDeviceId?: string;
	systemAudioEnabled?: boolean;
	webcamEnabled?: boolean;
	webcamDeviceId?: string;
	recordingsDir?: string;
}

export function createRecordingPreferencesStore(filePath: string) {
	let operationQueue: Promise<void> = Promise.resolve();

	const readFile = async (): Promise<Record<string, unknown>> => {
		try {
			const content = await fs.readFile(filePath, "utf-8");
			const parsed = parseJsonWithByteOrderMark<unknown>(content);
			return parsed && typeof parsed === "object" && !Array.isArray(parsed)
				? (parsed as Record<string, unknown>)
				: {};
		} catch {
			return {};
		}
	};

	return {
		async read(): Promise<Record<string, unknown>> {
			await operationQueue;
			return readFile();
		},
		async update(patch: RecordingPreferencesPatch): Promise<void> {
			const operation = operationQueue.then(async () => {
				const existing = await readFile();
				await fs.mkdir(path.dirname(filePath), { recursive: true });
				await fs.writeFile(
					filePath,
					JSON.stringify({ ...existing, ...patch }, null, 2),
					"utf-8",
				);
			});
			operationQueue = operation.catch(() => undefined);
			await operation;
		},
	};
}

const sharedStores = new Map<string, ReturnType<typeof createRecordingPreferencesStore>>();

/** Share one serialized queue per settings file so directory and device preferences never clobber each other. */
export function getSharedRecordingSettingsStore(filePath: string) {
	const resolvedPath = path.resolve(filePath);
	const existing = sharedStores.get(resolvedPath);
	if (existing) {
		return existing;
	}
	const store = createRecordingPreferencesStore(resolvedPath);
	sharedStores.set(resolvedPath, store);
	return store;
}
