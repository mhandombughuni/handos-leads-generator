import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { createInterface } from "node:readline";
import assert from "node:assert/strict";
const url = "http://localhost:8794/mcp";
export async function hosts(token) {
	const cwd = mkdtempSync(join(tmpdir(), "handos-qa-"));
	const env = {
		PATH: process.env.PATH,
		HOME: cwd,
		CODEX_HOME: cwd,
		HANDOS_TOKEN: token,
		MCP_INSPECTOR_SECRET_STORE: "memory",
		RUST_LOG: "off",
	};
	let host;
	try {
		const config = join(cwd, "server.json");
		writeFileSync(
			config,
			JSON.stringify({
				mcpServers: {
					handos: { type: "http", url, headers: { Authorization: "Bearer " + token } },
				},
			}),
			{ mode: 0o600 },
		);
		const result = spawnSync(
			process.env.INSPECTOR || "mcp-inspector",
			[
				"--cli",
				"--config",
				config,
				"--server",
				"handos",
				"--method",
				"tools/call",
				"--tool-name",
				"search_prospects",
				"--tool-arg",
				"target=Clinics",
				"state=VA",
				"city=Fairfax",
				"requestId=" + crypto.randomUUID(),
			],
			{ cwd, env, encoding: "utf8", timeout: 15_000 },
		);
		if (!result.stdout?.includes("Juniper")) {
			throw Error("Inspector search failed");
		}
		process.stdout.write("Inspector search passed\n");
		host = spawn(
			"codex",
			[
				"app-server",
				"-c",
				'mcp_servers.handos.url="' + url + '"',
				"-c",
				'mcp_servers.handos.bearer_token_env_var="HANDOS_TOKEN"',
			],
			{ env, cwd, stdio: ["pipe", "pipe", "ignore"] },
		);
		let id = 0;
		const waiting = new Map();
		createInterface({ input: host.stdout }).on("line", (line) => {
			const message = JSON.parse(line);
			waiting.get(message.id)?.(message);
		});
		function call(method, params) {
			return new Promise((resolve, reject) => {
				const timer = setTimeout(() => reject(Error(method + " timeout")), 15_000);
				id++;
				waiting.set(id, (msg) => {
					clearTimeout(timer);
					if (msg.error) {
						reject(
							Error(method + " " + msg.error.message.replaceAll(token, "[hidden]").slice(0, 140)),
						);
					} else {
						resolve(msg.result);
					}
				});
				host.stdin.write(JSON.stringify({ method, params, id }) + "\n");
			});
		}
		await call("initialize", {
			clientInfo: { name: "handosqa", version: "1.0.0" },
			capabilities: { experimentalApi: true },
		});
		host.stdin.write('{"method":"initialized"}\n');
		const { thread } = await call("thread/start", {
			cwd,
			ephemeral: true,
			approvalPolicy: "never",
			sandbox: "read-only",
		});
		const threadId = thread.id;
		const status = await call("mcpServerStatus/list", { threadId, serverName: "handos" });
		assert.ok(JSON.stringify(status).includes("search_prospects"));
		const invoke = (tool, args) =>
			call("mcpServer/tool/call", {
				threadId,
				server: "handos",
				tool,
				arguments: { ...args, requestId: crypto.randomUUID() },
			});
		const found = await invoke("search_prospects", {
			target: "Clinics",
			city: "Denver",
			state: "CO",
		});
		const { searchId, leads } = JSON.parse(found.content[0].text);
		const args = { searchId, ids: [leads[0].id] };
		assert.ok(JSON.stringify(await invoke("assess_prospects", args)).includes("ranked"));
		assert.ok(JSON.stringify(await invoke("prepare_shortlist", args)).includes("pending"));
		process.stdout.write("Codex MCP discovery, ranking and shortlist passed\n");
	} finally {
		host?.kill();
		rmSync(cwd, { recursive: true, force: true });
	}
}
