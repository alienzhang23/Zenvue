import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
const exec = promisify(execFile);
const cli = fileURLToPath(new URL("../skills/zenvue-recorder/scripts/zenvue.mjs", import.meta.url));

test("portable skill client authenticates, discovers, sends parameter files, sanitizes and rejects remote descriptors", async () => {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "zenvue-skill-test-"));
	const descriptor = path.join(dir, "agent-control.json");
	const parameters = path.join(dir, "params.json");
	const received = [];
	const server = createServer(async (req, res) => {
		assert.equal(req.headers.authorization, "Bearer fixture-only-token");
		let body = "";
		for await (const part of req) body += part;
		const command = JSON.parse(body);
		received.push(command);
		res.setHeader("Content-Type", "application/json");
		res.end(
			JSON.stringify({
				ok: true,
				state: "idle",
				source: { name: "Fixture", thumbnail: "do-not-print" },
				token: "do-not-print",
			}),
		);
	});
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	try {
		await fs.writeFile(
			descriptor,
			JSON.stringify({
				url: `http://127.0.0.1:${server.address().port}/v1`,
				token: "fixture-only-token",
			}),
		);
		const run = async (args) =>
			JSON.parse((await exec(process.execPath, [cli, ...args])).stdout);
		const discovered = await run(["discover", "--descriptor", descriptor]);
		assert.equal(discovered.connections[0].descriptorPath, descriptor);
		assert.equal(discovered.connections[0].state, "idle");
		assert.equal(discovered.connections[0].token, undefined);
		assert.equal(discovered.connections[0].source.thumbnail, undefined);
		await fs.writeFile(
			parameters,
			JSON.stringify({ text: "步骤一：打开设置", command: "start" }),
		);
		await run(["mark", "--descriptor", descriptor, "--params-file", parameters]);
		assert.deepEqual(received.at(-1), { text: "步骤一：打开设置", command: "mark" });
		const before = received.length;
		await assert.rejects(() => run(["unknown", "--descriptor", descriptor]));
		await fs.writeFile(
			descriptor,
			JSON.stringify({ url: "https://example.com/v1", token: "fixture-only-token" }),
		);
		await assert.rejects(() => run(["status", "--descriptor", descriptor]));
		assert.equal(received.length, before);
	} finally {
		server.closeAllConnections();
		await new Promise((resolve) => server.close(resolve));
		await fs.unlink(descriptor);
		await fs.unlink(parameters).catch(() => {});
		await fs.rmdir(dir);
	}
});
