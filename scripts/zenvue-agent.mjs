#!/usr/bin/env node
import fs from "node:fs/promises";
// The descriptor is a capability: keep it in the user's private profile.
const [descriptor, command, json = "{}"] = process.argv.slice(2);
if (!descriptor || !command) {
	console.error(
		"Usage: node zenvue-agent.mjs <profile/agent-control.json> sources|select|start|status|pause|resume|mark|zoom|stop|auto-zoom [JSON parameters]",
	);
	process.exit(1);
}
try {
	const { url, token } = JSON.parse(await fs.readFile(descriptor, "utf8"));
	const target = new URL(url);
	if (target.protocol !== "http:" || target.hostname !== "127.0.0.1" || target.pathname !== "/v1")
		throw new Error("Invalid local descriptor");
	const response = await fetch(target, {
		method: "POST",
		redirect: "error",
		headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
		body: JSON.stringify({ ...JSON.parse(json), command }),
		signal: AbortSignal.timeout(180000),
	});
	const result = await response.json();
	console.log(JSON.stringify(result, null, 2));
	if (!response.ok || result.ok === false) process.exitCode = 1;
} catch (error) {
	console.error(JSON.stringify({ ok: false, error: String(error) }));
	process.exitCode = 1;
}
