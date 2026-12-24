import { createServer } from "node:http";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { auth } from "@modelcontextprotocol/sdk/client/auth.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const serverUrl = new URL(
	process.env.HANDOS_DEMO === "1"
		? "https://handos-prospect-trial.handostech.workers.dev/mcp"
		: "http://localhost:8794/mcp",
);
export async function demo(open, target = "Home health agencies", city = "Fairfax", state = "VA") {
	const nonce = randomBytes(32).toString("hex");
	const callback = createServer();
	callback.listen(0, "127.0.0.1");
	await once(callback, "listening");
	const redirectUrl = "http://127.0.0.1:" + callback.address().port + "/callback";
	let registration, verifier, tokens, timer;
	const provider = {
		redirectUrl,
		clientMetadata: {
			client_name: "Handos SDK example",
			redirect_uris: [redirectUrl],
			grant_types: ["authorization_code"],
			response_types: ["code"],
			token_endpoint_auth_method: "none",
		},
		state: () => nonce,
		clientInformation: () => registration,
		saveClientInformation: (value) => {
			registration = value;
		},
		tokens: () => tokens,
		saveTokens: (value) => {
			tokens = value;
		},
		codeVerifier: () => verifier,
		saveCodeVerifier: (value) => {
			verifier = value;
		},
		redirectToAuthorization: open,
	};
	const client = new Client({ name: "handos-example", version: "1.0.0" });
	try {
		const code = new Promise((resolve, reject) => {
			timer = setTimeout(() => reject(Error("Authorization expired")), 300_000);
			callback.on("request", (req, res) => {
				const u = new URL(req.url, redirectUrl);
				if (
					req.method !== "GET" ||
					u.pathname !== "/callback" ||
					u.searchParams.get("state") !== nonce ||
					u.searchParams.get("iss") !== serverUrl.origin
				) {
					res.writeHead(400).end();
					return;
				}
				res
					.writeHead(303, {
						Location: serverUrl.origin + "/#agents",
						"Cache-Control": "no-store",
						"Referrer-Policy": "no-referrer",
					})
					.end();
				resolve(u.searchParams.get("code"));
			});
		});
		const options = { serverUrl, scope: "profile search save" };
		await auth(provider, options);
		const authorizationCode = await code;
		if (
			!authorizationCode ||
			(await auth(provider, { ...options, authorizationCode })) !== "AUTHORIZED"
		) {
			throw Error("No access");
		}
		await client.connect(new StreamableHTTPClientTransport(serverUrl, { authProvider: provider }));
		async function run(name, input) {
			const result = await client.callTool({
				name,
				arguments: { ...input, requestId: crypto.randomUUID() },
			});
			if (result.isError) {
				throw Error("Check the permissions and tool inputs");
			}
			return result.structuredContent;
		}
		const { searchId, leads } = await run("search_prospects", { target, city, state });
		const { ranked } = await run("assess_prospects", { searchId, ids: leads.map((l) => l.id) });
		const proposal = await run("prepare_shortlist", {
			searchId,
			ids: ranked.slice(0, 3).map((r) => r.id),
		});
		return proposal.status;
	} finally {
		clearTimeout(timer);
		callback.close();
		await client.close();
	}
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	try {
		const status = await demo(
			(url) =>
				process.stdout.write(
					"Open in your browser to authorize the local example:\n" + url.href + "\n",
				),
			...process.argv.slice(2),
		);
		process.stdout.write(
			"Shortlist " + status + ". In Connected Agents, refresh activity and review the proposal.\n",
		);
	} catch {
		process.stderr.write(
			"Connection incomplete. Check the preview, permissions and search inputs.\n",
		);
		process.exitCode = 1;
	}
}
