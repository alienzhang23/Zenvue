import fs from "node:fs";
import { resolveDefaultRecordingsDir } from "./defaultRecordingsDir";
import { resolveZenvueProfile } from "./zenvueProfile";
import path from "node:path";
import { app } from "electron";

if (process.env["VITE_DEV_SERVER_URL"]) {
	const devUserDataPath = path.join(app.getPath("appData"), "Zenvue-dev");
	app.setPath("userData", devUserDataPath);
	app.setPath("sessionData", path.join(devUserDataPath, "session"));
} else {
	const profile = resolveZenvueProfile({
		appName: app.name,
		appData: app.getPath("appData"),
		currentUserData: app.getPath("userData"),
		platform: process.platform,
		exists: fs.existsSync,
	});
	if (profile !== app.getPath("userData")) {
		app.setPath("userData", profile);
		app.setPath("sessionData", profile);
	}
}

function getExePathSafely(): string {
	try {
		return app.getPath("exe");
	} catch {
		return "";
	}
}

export const USER_DATA_PATH = app.getPath("userData");
export const RECORDINGS_DIR = resolveDefaultRecordingsDir({
	isPackaged: app.isPackaged === true,
	isDevServer: Boolean(process.env["VITE_DEV_SERVER_URL"]),
	platform: process.platform,
	exePath: getExePathSafely(),
	appPath: typeof app.getAppPath === "function" ? app.getAppPath() : "",
	userDataPath: USER_DATA_PATH,
});
