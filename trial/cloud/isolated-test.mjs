import { DatabaseSync } from "node:sqlite";
import { build } from "esbuild";
import assert from "node:assert/strict";
import Stripe from "stripe";
await build({
	entryPoints: ["src/api.js"],
	outfile: "generated/test-api.mjs",
	loader: { ".txt": "text" },
	platform: "node",
	format: "esm",
	bundle: true,
	external: ["stripe"],
});
const { handle } = await import("./generated/test-api.mjs");
const db = new DatabaseSync(":memory:");
const storage = {
	sql: {
		exec(query, ...args) {
			if (query.includes(";") && !args.length) {
				return db.exec(query);
			}
			const rows = db.prepare(query).all(...args);
			return { toArray: () => rows, rowsWritten: db.prepare("select changes() n").get().n };
		},
	},
	transactionSync(fn) {
		db.exec("BEGIN");
		try {
			const value = fn();
			db.exec("COMMIT");
			return value;
		} catch (error) {
			db.exec("ROLLBACK");
			throw error;
		}
	},
};
const env = {
	STAGE: "local",
	INVITE: crypto.randomUUID(),
	SOURCES: "fixtures",
	QUOTAS: JSON.stringify({
		search: 3,
		source: 3,
		assistant: 3,
		ai: 1,
		budget: 4000,
		globalBudget: 4000,
	}),
};
const person = {
	password: crypto.randomUUID(),
	code: env.INVITE,
	company: "Fable",
	targets: "Hotels",
	industry: "Training",
	offer: "Onboarding",
};
const cookies = {};
async function call(w, path, data = {}, status = 200, headers = {}) {
	const r = await handle(
		new Request("https://example.invalid/" + path, {
			method: "POST",
			headers: { cookie: cookies[w] || "", ...headers },
			body: JSON.stringify(data),
		}),
		storage,
		env,
	);
	const result = await r.json();
	if (status) {
		assert.equal(r.status, status, path + " " + JSON.stringify(result).slice(0, 160));
	}
	if (r.headers.get("set-cookie")) {
		cookies[w] = r.headers.get("set-cookie").split(";")[0];
	}
	return { ...result, status: r.status };
}
const search = { city: "Denver", state: "CO", target: "Hotels" };
const brief = { brief: "Find hotels in Denver, CO" };
await call("a", "workspace", {}, 401);
for (const w of ["a", "b"]) {
	await call(w, "signup", { ...person, email: w + "@example.invalid", company: "Fable " + w });
}
await call("a", "plan", { brief: "x" }, 400);
const proposal = await call("a", "plan", brief);
assert.ok(!proposal.usage.totals.some((t) => t.kind === "search"));
assert.equal((await call("a", "plan", brief)).cached, true);
assert.ok(!(await call("b", "plan", brief)).cached);
const found = await call("a", "search", search);
const ids = found.leads.map((l) => l.id);
assert.equal((await call("a", "search", search)).cached, true);
assert.equal((await call("a", "assess", { ids })).items.length, 8);
const campaign = (await call("a", "workspace")).campaigns[0].id;
await call("a", "bulk", { campaign, ids });
await call("a", "update", { id: ids[0], draft: "private example" });
await call("a", "dismiss", { id: ids[0] });
await call("a", "run", { campaign });
await call("b", "bulk", { ids, owner: 1 }, 400);
await call("b", "run", { campaign }, 400);
await call("b", "update", { id: ids[0], draft: "tamper" }, 400);
await call("b", "assess", { ids }, 404);
await call("b", "dismiss", { id: ids[0] }, 400);
assert.equal((await call("b", "export", { owner: 1 })).records.length, 0);
assert.equal((await call("a", "export")).studio.events.at(-1).body, "private example");
await call("b", "search", search);
assert.equal((await call("b", "workspace")).saved.length, 0);
assert.ok(!(await call("b", "workspace")).dismissed.length);
const batch = await Promise.all(
	["Boston", "Dallas", "Reno", "Boise"].map((city) => call("a", "search", { ...search, city }, 0)),
);
assert.ok(batch.filter((x) => x.status === 200).length <= 2 && batch.some((x) => x.status === 429));
await call("a", "search", { ...search, target: "Clinics" }, 0);
await call("a", "search", { ...search, target: "Colleges" }, 429);
let external = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async () => {
	external++;
	return new Response("busy", { status: 503 });
};
env.STAGE = "staging";
env.SOURCES = "public";
await call("b", "search", { ...search, target: "Restaurants" }, 503);
assert.equal(external, 2);
await call("b", "search", { ...search, target: "Gyms" }, 429);
assert.equal(external, 2);
env.AI_ENABLED = "true";
env.AI_TOKEN = "fake";
env.AI_ACCOUNT_ID = "stub";
env.AI_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const responses = await Promise.all(
	["Find hotels in Austin", "Look for offices in Boston"].map((value) =>
		call("a", "plan", { brief: value }, 0),
	),
);
assert.equal(responses.filter((x) => x.status === 429).length, 1);
assert.equal(external, 3);
await call("b", "plan", { brief: "Hotels near Boston" }, 429);
assert.equal(external, 3);
globalThis.fetch = realFetch;
env.STAGE = "local";
env.AI_ENABLED = "false";
env.SOURCES = "fixtures";
await call("a", "stripe/webhook", {}, 404);
env.STRIPE_TEST = "true";
env.STRIPE_TEST_KEY = "sk_test_" + crypto.randomUUID();
env.STRIPE_WEBHOOK_SECRET = "whsec_" + crypto.randomUUID();
env.TEST_PLAN = JSON.stringify({ price: "price_test", limits: { search: 10 } });
await call("a", "search", search, 403);
db.exec("INSERT INTO subscriptions(owner,customer,subscription) VALUES(1,'cus_test','sub_test')");
const now = Math.floor(Date.now() / 1000);
const event = {
	id: "evt_1",
	created: now,
	livemode: false,
	type: "customer.subscription.created",
	data: {
		object: {
			id: "sub_test",
			object: "subscription",
			customer: "cus_test",
			status: "active",
			livemode: false,
			items: { data: [{ current_period_end: now + 3600, price: { id: "price_test" } }] },
		},
	},
};
const stripe = new Stripe(env.STRIPE_TEST_KEY);
async function deliver(e, status = 200) {
	const sig = stripe.webhooks.generateTestHeaderString({
		payload: JSON.stringify(e),
		secret: env.STRIPE_WEBHOOK_SECRET,
	});
	return call("", "stripe/webhook", e, status, { "stripe-signature": sig });
}
await call("", "stripe/webhook", event, 400);
await deliver({ ...event, livemode: true }, 400);
await deliver(event);
await deliver(event);
assert.equal(db.prepare("select count(*) n from stripe_events").get().n, 1);
await call("a", "search", { ...search, target: "Restaurants" });
await call("b", "search", search, 403);
await deliver({ ...event, id: "evt_2", type: "customer.subscription.deleted", created: now + 1 });
await deliver({ ...event, id: "evt_3" });
await call("a", "search", search, 403);
env.STRIPE_TEST = "false";
await call("a", "clear", { confirm: "CLEAR UNSAVED" });
assert.equal((await call("a", "export")).records.length, 8);
await call("a", "revoke");
await call("a", "workspace", {}, 401);
await call("b", "workspace");
db.close();
process.stdout.write(
	"Isolated API, workspace, quota, source retries, assistant cache, simulation, Stripe and revocation checks passed.\n",
);
await build({
	entryPoints: ["src/discovery.js"],
	outfile: "generated/test-discovery.mjs",
	loader: { ".txt": "text" },
	platform: "node",
	format: "esm",
	bundle: true,
});
const { discover } = await import("./generated/test-discovery.mjs");
try {
	const node = {
		id: 1,
		type: "node",
		lat: 39,
		lon: -105,
		tags: { name: "Fictional hotel", tourism: "hotel" },
	};
	globalThis.fetch = async () =>
		Response.json({ elements: [node, node, null, { ...node, id: 2, tags: { name: [] } }] });
	const directory = await discover(
		{ target: "Hotels", city: "Denver", state: "CO", page: 0, source: "directory" },
		() => {},
	);
	assert.equal(directory.leads.length, 1);
	assert.equal(directory.leads[0].inferredState, true);
	for (const state of ["NY", "CO"]) {
		const row =
			state === "NY"
				? { current_entity_name: "Example", dos_id: "123" }
				: { entityname: "Example", entityid: "123" };
		let endpoint;
		globalThis.fetch = async (url) => {
			endpoint = url;
			return Response.json([row, row, {}, null]);
		};
		const data = await discover({ state, target: "Example", source: "registry" }, () => {});
		assert.equal(data.leads.length, 1);
		assert.ok(endpoint.includes(state === "NY" ? "n9v6-gdp6" : "4ykn-tg5h"));
	}
} finally {
	globalThis.fetch = realFetch;
}
