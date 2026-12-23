import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import assert from "node:assert/strict";
const origin = "http://localhost:8792";
const code = process.env.TRIAL_CODE || parseEnv(readFileSync(".dev.vars", "utf8")).INVITE;
const stamp = crypto.randomUUID();
let cookie = "";
async function call(path, body = {}, status = 200) {
	const r = await fetch(origin + "/" + path, {
		method: "POST",
		headers: { cookie, "X-Trial": "1", "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
	assert.equal(r.status, status, path + " " + (await r.clone().text()).slice(0, 120));
	cookie = r.headers.get("set-cookie")?.split(";")[0] || cookie;
	return r.json();
}
{
	const info = {
		email: stamp + "@example.org",
		password: crypto.randomUUID(),
		company: "Acme",
		industry: "Accounting",
		targets: "Hotels",
		offer: "Payroll",
		code,
	};
	await call("workspace", {}, 401);
	assert.match((await call("signup", { ...info, code: "" }, 400)).error, /local INVITE/);
	await call("signup", { ...info, code: " " + code + " " });
	assert.match((await call("signup", info, 400)).error, /Sign in instead/);
	const search = { state: "CO", source: "registry", city: "Denver", target: "Construction" };
	const { leads } = await call("search", search);
	assert.ok(
		leads.length >= 2 && leads.every((l) => l.registration && l.source === "Local fixture"),
	);
	const { leads: ny } = await call("search", { ...search, state: "NY", city: "" });
	assert.ok(ny.length && ny[0].source === "Local fixture");
	await call("search", { ...search, state: "TX" }, 503);
	const saved = { id: leads[0].id, draft: "demo" };
	await call("update", saved);
	const ids = leads.slice(0, 2).map((l) => l.id);
	const { campaigns } = await call("workspace");
	const campaign = campaigns[0].id;
	const sequence = campaigns[0].sequence;
	sequence[0].B.subject = "Hello {{first_name}}";
	await call("sequence", { campaign, sequence });
	await call("bulk", { campaign, ids });
	assert.equal((await call("bulk", { campaign, ids })).campaigns[0].members.length, 2);
	const first = await call("run", { campaign });
	assert.equal(first.events[0].subject, "Hello " + leads[1].company + " team");
	assert.equal(first.events[1].body, "demo");
	assert.equal((await call("run", { campaign })).events.length, 2);
	for (const kind of ["Opened", "Opened", "Replied", "Booked"]) {
		await call("event", { campaign, id: ids[0], kind });
	}
	for (const offset of [3, 7]) {
		assert.equal((await call("run", { campaign, advance: true })).offset, offset);
		await call("run", { campaign });
	}
	assert.equal((await call("workspace")).events.length, 7);
	await call("logout");
	await call("workspace", {}, 401);
	await call("signup", { ...info, email: "b" + stamp + "@example.org" });
	assert.equal((await call("workspace")).saved.length, 0);
	await call("update", saved, 400);
	await call("login", info);
	assert.equal((await call("workspace")).saved.find((l) => l.id === ids[0]).stage, "Booked");
	process.stdout.write("Account isolation, session, NY and CO filings, saved pipeline passed");
}
