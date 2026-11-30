import { ipcMain, type IpcMainInvokeEvent } from "electron";

// A shared internal boundary; the external agent protocol exposes a fixed subset.
const commands = new Map<string, (event: IpcMainInvokeEvent, ...args: any[]) => any>();
export function registerRecordingCommand(
	channel: string,
	handler: (event: IpcMainInvokeEvent, ...args: any[]) => any,
) {
	commands.set(channel, handler);
	ipcMain.handle(channel, handler);
}
export async function runRecordingCommand(channel: string, ...args: unknown[]) {
	const handler = commands.get(channel);
	if (!handler) throw new Error("Recording command unavailable");
	const result = await handler(undefined as unknown as IpcMainInvokeEvent, ...args);
	if (result?.success === false)
		throw new Error(result.error || result.message || "Recording failed");
	return result;
}
