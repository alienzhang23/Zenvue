const { uIOhook } = require("uiohook-napi");

const parent = process.parentPort;
for (const name of ["mousedown", "mouseup", "keydown", "keyup"]) {
	uIOhook.on(name, (event) => parent.postMessage({ name, event }));
}

uIOhook.start();
parent.postMessage("ready");
