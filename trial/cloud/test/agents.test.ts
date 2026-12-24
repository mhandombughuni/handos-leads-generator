import { exports } from "cloudflare:workers";
import { runInDurableObject } from "cloudflare:test";
import { createHash, randomBytes } from "node:crypto";
import { expect, it } from "vite-plus/test";
import { remote } from "../src/remote";
const url = "http://localhost:8794/mcp";
it("does not serve MCP or issue grants by default", async () => {
	for (const endpoint of [
		url,
		"http://localhost:8794/oauth/register",
		"http://localhost:8794/agents",
	]) {
		expect((await exports.default.fetch(endpoint, { method: "POST" })).status).toBe(404);
	}
});
it("rejects expired and wrong-audience grants in the Worker", async () => {
	const checks = await runInDurableObject(
		exports.Trial.getByName("oauth-unit"),
		async (_, state) => {
			const token = randomBytes(32).toString("base64url");
			const get = async () =>
				(
					await remote(
						new Request(url, { headers: { Authorization: "Bearer " + token } }),
						state.storage,
						{},
					)
				).status;
			const first = await get();
			const db = state.storage.sql;
			db.exec(
				"INSERT INTO agent_grants(id,owner,token,permissions,context,until) VALUES('unit',1,?,'profile',?,?)",
				createHash("sha256").update(token).digest("base64url"),
				JSON.stringify({ audience: url }),
				Date.now() + 60_000,
			);
			const valid = await get();
			db.exec("UPDATE agent_grants SET until=? WHERE id='unit'", Date.now() - 1);
			const expired = await get();
			db.exec(
				"UPDATE agent_grants SET until=?,context=? WHERE id='unit'",
				Date.now() + 60_000,
				JSON.stringify({ audience: url + "/other" }),
			);
			return [first, valid, expired, await get()];
		},
	);
	// An authenticated GET reaches the POST-only transport.
	expect(checks).toEqual([401, 405, 401, 401]);
});
it("pins hosted metadata to the demo and blocks cross-origin requests", async () => {
	const result = await runInDurableObject(
		exports.Trial.getByName("agent-demo-test"),
		async (_, state) => {
			const base = "https://handos-prospect-trial.handostech.workers.dev";
			const env = { STAGE: "demo" };
			const metadata = await remote(
				new Request(base + "/.well-known/oauth-protected-resource/mcp"),
				state.storage,
				env,
			);
			const denied = await remote(
				new Request(base + "/mcp", { headers: { Origin: "https://example.com" } }),
				state.storage,
				env,
			);
			return [await metadata.text(), denied.status];
		},
	);
	expect(result[0]).toContain("https://handos-prospect-trial.handostech.workers.dev/mcp");
	expect(result[1]).toBe(403);
});
