#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

const commands = new Set([
	"discover",
	"status",
	"sources",
	"select",
	"start",
	"pause",
	"resume",
	"mark",
	"stop",
	"auto-zoom",
	"zoom",
]);
function options(argv) {
	const command = argv.shift();
	if (!commands.has(command))
		throw new Error(
			"Command must be discover, status, sources, select, start, pause, resume, mark, zoom, stop or auto-zoom",
		);
	const opts = { command };
	while (argv.length) {
		const flag = argv.shift();
		if (
			!["--descriptor", "--json", "--params-file"].includes(flag) ||
			!argv.length ||
			Object.hasOwn(opts, flag)
		)
			throw new Error("Invalid or repeated option: " + flag);
		opts[flag] = argv.shift();
	}
	if (opts["--json"] && opts["--params-file"])
		throw new Error("Use --json or --params-file, not both");
	return opts;
}
function sanitize(value) {
	if (Array.isArray(value)) return value.map(sanitize);
	if (value && typeof value === "object")
		return Object.fromEntries(
			Object.entries(value)
				.filter(([k]) => !["token", "thumbnail", "appIcon"].includes(k))
				.map(([k, v]) => [k, sanitize(v)]),
		);
	return value;
}
async function call(file, command, params = {}, timeoutMs = 180000) {
	const descriptor = JSON.parse(await fs.readFile(file, "utf8"));
	const url = new URL(descriptor.url);
	if (
		url.protocol !== "http:" ||
		url.hostname !== "127.0.0.1" ||
		url.pathname !== "/v1" ||
		url.username ||
		url.password ||
		url.search ||
		url.hash ||
		typeof descriptor.token !== "string" ||
		!descriptor.token
	)
		throw new Error("Invalid local descriptor");
	const response = await fetch(url, {
		method: "POST",
		redirect: "error",
		headers: {
			Authorization: "Bearer " + descriptor.token,
			"Content-Type": "application/json",
		},
		body: JSON.stringify({ ...params, command }),
		signal: AbortSignal.timeout(timeoutMs),
	});
	const result = sanitize(await response.json());
	if (!response.ok || result.ok === false) {
		if (timeoutMs === 3000) throw new Error("Unavailable connection");
		console.log(JSON.stringify(result, null, 2));
		process.exitCode = 1;
		return null;
	}
	return result;
}
try {
	const opts = options(process.argv.slice(2));
	const explicit = opts["--descriptor"] || process.env.ZENVUE_AGENT_DESCRIPTOR;
	if (opts.command === "discover") {
		const roots =
			process.platform === "win32"
				? [process.env.APPDATA].filter(Boolean)
				: [
						path.join(os.homedir(), "Library", "Application Support"),
						process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"),
					];
		const candidates = explicit
			? [path.resolve(explicit)]
			: roots.flatMap((root) =>
					["Zenvue", "zenvue", "Recordly Enhanced"].map((name) =>
						path.join(root, name, "agent-control.json"),
					),
				);
		const connections = [];
		const unavailable = [];
		for (const file of [...new Set(candidates)]) {
			try {
				await fs.access(file);
			} catch {
				if (explicit)
					unavailable.push({ descriptorPath: file, error: "Descriptor not found" });
				continue;
			}
			try {
				const status = await call(file, "status", {}, 3000);
				if (status) connections.push({ descriptorPath: file, ...status });
			} catch {
				unavailable.push({
					descriptorPath: file,
					error: "Cannot connect; descriptor invalid, stale or Zenvue unavailable",
				});
			}
		}
		console.log(
			JSON.stringify(
				{
					ok: connections.length > 0,
					connections,
					unavailable,
					...(!connections.length
						? {
								hint: "Start Zenvue with --agent-control, or specify --descriptor. Do not terminate existing instances automatically.",
							}
						: {}),
				},
				null,
				2,
			),
		);
		if (!connections.length) process.exitCode = 1;
	} else {
		if (!explicit)
			throw new Error(
				"Specify --descriptor, or set ZENVUE_AGENT_DESCRIPTOR. Use discover first.",
			);
		const params = JSON.parse(
			opts["--params-file"]
				? await fs.readFile(opts["--params-file"], "utf8")
				: opts["--json"] || "{}",
		);
		if (!params || typeof params !== "object" || Array.isArray(params))
			throw new Error("Parameters must be a JSON object");
		const result = await call(path.resolve(explicit), opts.command, params);
		if (result) console.log(JSON.stringify(result, null, 2));
	}
} catch (error) {
	// Never echo descriptor contents, request headers, or untrusted server errors.
	console.error(
		JSON.stringify({
			ok: false,
			error: error instanceof SyntaxError ? "Invalid JSON" : String(error.message),
		}),
	);
	process.exitCode = 1;
}
