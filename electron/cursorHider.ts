import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const PY_HIDE_WIN = `
import ctypes, sys

class POINT(ctypes.Structure):
    _fields_ = [("x", ctypes.c_long), ("y", ctypes.c_long)]

class CURSORINFO(ctypes.Structure):
    _fields_ = [
        ("cbSize", ctypes.c_uint),
        ("flags", ctypes.c_uint),
        ("hCursor", ctypes.c_void_p),
        ("ptScreenPos", POINT),
    ]

user32 = ctypes.windll.user32
CURSOR_SHOWING = 0x00000001

for _ in range(32):
    info = CURSORINFO()
    info.cbSize = ctypes.sizeof(CURSORINFO)
    if user32.GetCursorInfo(ctypes.byref(info)) and not (info.flags & CURSOR_SHOWING):
        sys.exit(0)
    user32.ShowCursor(False)

sys.exit(0)
`.trim();

const PY_SHOW_WIN = `
import ctypes, sys

class POINT(ctypes.Structure):
    _fields_ = [("x", ctypes.c_long), ("y", ctypes.c_long)]

class CURSORINFO(ctypes.Structure):
    _fields_ = [
        ("cbSize", ctypes.c_uint),
        ("flags", ctypes.c_uint),
        ("hCursor", ctypes.c_void_p),
        ("ptScreenPos", POINT),
    ]

user32 = ctypes.windll.user32
CURSOR_SHOWING = 0x00000001

for _ in range(32):
    info = CURSORINFO()
    info.cbSize = ctypes.sizeof(CURSORINFO)
    if user32.GetCursorInfo(ctypes.byref(info)) and (info.flags & CURSOR_SHOWING):
        sys.exit(0)
    user32.ShowCursor(True)

sys.exit(0)
`.trim();

function getPowerShellCommand(show: boolean) {
	const desiredFlag = show ? 1 : 0;
	const showLiteral = show ? "$true" : "$false";

	return [
		'$signature = @"',
		"using System;",
		"using System.Runtime.InteropServices;",
		"public struct POINT { public int X; public int Y; }",
		"public struct CURSORINFO { public int cbSize; public int flags; public IntPtr hCursor; public POINT ptScreenPos; }",
		"public static class CursorNative {",
		'  [DllImport("user32.dll")] public static extern int ShowCursor(bool show);',
		'  [DllImport("user32.dll")] public static extern bool GetCursorInfo(ref CURSORINFO info);',
		"}",
		'"@;',
		"Add-Type -TypeDefinition $signature -Language CSharp -ErrorAction SilentlyContinue | Out-Null;",
		"$info = New-Object CURSORINFO;",
		"$info.cbSize = [Runtime.InteropServices.Marshal]::SizeOf([type]CURSORINFO);",
		"for ($i = 0; $i -lt 32; $i++) {",
		"  if ([CursorNative]::GetCursorInfo([ref]$info) -and (($info.flags -band 1) -eq " +
			desiredFlag +
			")) { exit 0 }",
		"  [CursorNative]::ShowCursor(" + showLiteral + ") | Out-Null;",
		"}",
		"exit 0",
	].join(" ");
}

async function runCursorCommand(executable: string, args: string[], timeout: number) {
	try {
		await execFileAsync(executable, args, { timeout, windowsHide: true });
		return true;
	} catch {
		return false;
	}
}

async function runPythonSnippet(code: string) {
	for (const executable of ["python", "python3", "py"]) {
		if (await runCursorCommand(executable, ["-c", code], 5000)) {
			return true;
		}
	}
	return false;
}

function runPowerShellSnippet(command: string) {
	return runCursorCommand(
		"powershell.exe",
		["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", command],
		8000,
	);
}

let cursorHidden = false;
let cursorOperation: Promise<boolean> | null = null;

function setCursorHidden(hidden: boolean): Promise<boolean> {
	if (process.platform !== "win32") return Promise.resolve(false);

	const change = async () => {
		if (cursorHidden === hidden) return false;
		const success =
			(await runPythonSnippet(hidden ? PY_HIDE_WIN : PY_SHOW_WIN)) ||
			(await runPowerShellSnippet(getPowerShellCommand(!hidden)));
		if (success) cursorHidden = hidden;
		return success;
	};
	// A quick restart can ask to hide the cursor again while it is being restored.
	const operation = cursorOperation ? cursorOperation.then(change) : change();
	cursorOperation = operation;
	void operation.then(() => {
		if (cursorOperation === operation) cursorOperation = null;
	});
	return operation;
}

export function hideCursor() {
	return setCursorHidden(true);
}

export function showCursor() {
	return setCursorHidden(false);
}
