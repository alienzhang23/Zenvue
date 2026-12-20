import fs from "node:fs";
import path from "node:path";

/** Verify that a directory can be created and written to on the current OS/ACL. */
export function isDirectoryWritable(dirPath: string): boolean {
	try {
		fs.mkdirSync(dirPath, { recursive: true });
		const probePath = path.join(dirPath, `.zenvue-write-check-${process.pid}-${Date.now()}`);
		fs.writeFileSync(probePath, "", "utf-8");
		fs.unlinkSync(probePath);
		return true;
	} catch {
		return false;
	}
}

export function resolveDefaultRecordingsDir(options: {
	isPackaged: boolean;
	isDevServer: boolean;
	platform: NodeJS.Platform;
	exePath: string;
	appPath: string;
	userDataPath: string;
	canWrite?: (dirPath: string) => boolean;
}): string {
	const fallback = path.resolve(path.join(options.userDataPath, "recordings"));
	let candidate: string | null = null;

	if (options.isPackaged && options.platform === "win32" && options.exePath) {
		candidate = path.join(path.dirname(options.exePath), "recordings");
	} else if (!options.isPackaged && options.isDevServer && options.appPath) {
		candidate = path.join(options.appPath, "recordings");
	}

	if (!candidate) {
		return fallback;
	}

	const resolvedCandidate = path.resolve(candidate);
	const canWrite = options.canWrite ?? isDirectoryWritable;
	return canWrite(resolvedCandidate) ? resolvedCandidate : fallback;
}
