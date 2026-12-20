import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveDefaultRecordingsDir } from "./defaultRecordingsDir";

describe("resolveDefaultRecordingsDir", () => {
	const userDataPath = path.resolve("fixtures/userData");
	const appPath = path.resolve("fixtures/app");
	const exePath = path.resolve("fixtures/install/Zenvue.exe");

	it("uses a recordings folder beside the Windows packaged executable when writable", () => {
		const result = resolveDefaultRecordingsDir({
			isPackaged: true,
			isDevServer: false,
			platform: "win32",
			exePath,
			appPath,
			userDataPath,
			canWrite: () => true,
		});
		expect(result).toBe(path.resolve(path.dirname(exePath), "recordings"));
	});

	it("falls back to userData/recordings when the install directory is not writable", () => {
		const result = resolveDefaultRecordingsDir({
			isPackaged: true,
			isDevServer: false,
			platform: "win32",
			exePath,
			appPath,
			userDataPath,
			canWrite: () => false,
		});
		expect(result).toBe(path.resolve(userDataPath, "recordings"));
	});

	it("uses appPath/recordings in dev server mode when writable", () => {
		const result = resolveDefaultRecordingsDir({
			isPackaged: false,
			isDevServer: true,
			platform: "win32",
			exePath,
			appPath,
			userDataPath,
			canWrite: () => true,
		});
		expect(result).toBe(path.resolve(appPath, "recordings"));
	});

	it("uses userData/recordings on macOS packaged builds and non-dev test runs", () => {
		expect(
			resolveDefaultRecordingsDir({
				isPackaged: true,
				isDevServer: false,
				platform: "darwin",
				exePath,
				appPath,
				userDataPath,
				canWrite: () => true,
			}),
		).toBe(path.resolve(userDataPath, "recordings"));
		expect(
			resolveDefaultRecordingsDir({
				isPackaged: false,
				isDevServer: false,
				platform: "win32",
				exePath,
				appPath,
				userDataPath,
				canWrite: () => true,
			}),
		).toBe(path.resolve(userDataPath, "recordings"));
	});
});
