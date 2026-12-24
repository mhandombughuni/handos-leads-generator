import { enabled, tables, manage, issuer, disconnect } from "./agent-store";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import cities from "../../../lib/us-map-cities.json";
const states = [...new Set(cities.map((c) => c[1]))].sort((a, b) => a.localeCompare(b));
const field = z.string().trim().min(2).max(90);
const profile = z.object({
	company: field,
	industry: field,
	targets: field,
	offer: field,
	geography: z.string().trim().max(80).default(""),
	objective: z.string().trim().max(140).default(""),
});
const credentials = z.object({
	email: z.string().trim().email().max(254).toLowerCase(),
	password: z.string().min(10).max(128),
});
const hash = (s) => createHash("sha256").update(s).digest("hex");
const random = () => randomBytes(32).toString("hex");
async function derive(password, salt) {
	const enc = new TextEncoder();
	const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, [
		"deriveBits",
	]);
	return crypto.subtle.deriveBits(
		{ name: "PBKDF2", hash: "SHA-256", iterations: 100_000, salt: enc.encode(salt) },
		key,
		256,
	);
}
import { studio } from "./studio";
import { authorize, setup, meter, throttle, bounded } from "./limits";
import { review } from "./review";
import { sourceFor } from "./provider";
import { billing, billingTables, entitled, webhook } from "./billing";
export const criteria = z.strictObject({
	state: z.enum(["", ...states]),
	city: z.string().trim().max(80),
	zip: z
		.string()
		.regex(/^([0-9]{5})?$/)
		.optional(),
	target: field,
	source: z.enum(["directory", "registry"]).default("directory"),
	page: z.number().int().min(0).max(8).default(0),
});
export async function discoverBatch(env, owner, usage, params) {
	if (/@|(?:\d[\s().+-]*){7}/.test(params.target + " " + params.city)) {
		throw Error();
	}
	return bounded(owner, async () => {
		usage.charge("search");
		const value = await sourceFor(env)(params, usage.charge);
		return { ...value, criteria: params, retrievedAt: Date.now() };
	});
}
export function database(db) {
	const sql = (statement) => ({
		get: (...args) => db.exec(statement, ...args).toArray()[0],
		all: (...args) => db.exec(statement, ...args).toArray(),
		run: (...args) => ({ changes: db.exec(statement, ...args).rowsWritten }),
	});
	return sql;
}
export async function handle(request, storage, env) {
	const invite = env.INVITE;
	const db = storage.sql;
	const headers = new Headers({ "Cache-Control": "no-store" });
	const reply = (value, status = 200) => Response.json(value, { headers, status });
	const fail = (error, status = 400) => reply({ error }, status);
	const sql = database(db);
	db.exec(`CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,salt TEXT,pw BLOB,profile TEXT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,owner INTEGER,expires INTEGER);
CREATE TABLE IF NOT EXISTS prospects(owner INTEGER,id TEXT,record TEXT,stage TEXT,draft TEXT,PRIMARY KEY(owner,id));`);
	if (!["local", "demo", "staging"].includes(env.STAGE)) {
		return fail("Release disabled", 503);
	}
	setup(db);
	try {
		const service = billing(env);
		if (service) {
			billingTables(db);
		}
		const action = new URL(request.url).pathname;
		if (!request.body || Number(request.headers.get("content-length")) > 32_768) {
			return fail("Invalid request size");
		}
		let raw = "";
		for await (const chunk of request.body.pipeThrough(new TextDecoderStream())) {
			raw += chunk;
			if (raw.length > 30_000) {
				return fail("Too large");
			}
		}
		if (action === "/stripe/webhook") {
			if (!service) {
				return fail("Unavailable", 404);
			}
			try {
				await webhook(raw, request.headers.get("stripe-signature"), service, storage, sql);
				return reply({ ok: true });
			} catch {
				return fail("Invalid webhook");
			}
		}
		const body = JSON.parse(raw);
		const cookie = enabled(env) && env.STAGE === "local" ? "handosAgentTrial" : "trial";
		const token = hash(
			request.headers
				.get("Cookie")
				?.match(new RegExp("(?:^|; )" + cookie + "=([a-f0-9]{64})(?:;|$)"))?.[1] || "",
		);
		const user = sql(
			"SELECT users.id,profile FROM users JOIN sessions ON users.id=owner WHERE token=? AND expires>?",
		).get(token, Date.now());
		if (action === "/signup" || action === "/login") {
			throttle(sql, "ip:" + hash(request.headers.get("CF-Connecting-IP") || "local"), 30);
			const { email, password } = credentials.parse(body);
			throttle(sql, "login:" + hash(email), 8);
			let owner;
			if (action === "/signup") {
				const localReview = env.STAGE === "local" && env.SOURCES === "fixtures";
				if (!invite || typeof body.code !== "string" || body.code.trim() !== invite) {
					if (localReview) {
						return fail(
							"Use the local INVITE value from trial/cloud/.dev.vars. The hosted demo has a separate code.",
						);
					}
					return fail("Unable to create account. Check your invitation or sign in.");
				}
				const info = profile.parse(body),
					salt = random(),
					pw = await derive(password, salt, 64);
				const saved = sql("INSERT OR IGNORE INTO users(email,salt,pw,profile) VALUES(?,?,?,?)").run(
					email,
					salt,
					pw,
					JSON.stringify(info),
				);
				if (!saved.changes) {
					if (localReview) {
						return fail(
							"This email already has a local workspace. Choose Sign in instead or use a different test email.",
						);
					}
					return fail("Unable to create account. Check your invitation or sign in.");
				}
				owner = sql("SELECT id FROM users WHERE email=?").get(email).id;
			} else {
				const row = sql("SELECT * FROM users WHERE email=?").get(email);
				const pw = await derive(password, row?.salt || random(), 64);
				if (!row || !timingSafeEqual(row.pw, pw)) {
					return fail("Check your email and password.");
				}
				owner = row.id;
			}
			const key = random();
			sql("DELETE FROM sessions WHERE expires<=? OR token=?").run(Date.now(), token);
			sql("INSERT INTO sessions VALUES(?,?,?)").run(hash(key), owner, Date.now() + 86_400_000);
			headers.set(
				"Set-Cookie",
				cookie + "=" + key + "; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=86400",
			);
			return reply({ ok: true });
		}
		if (!user) {
			return fail("Sign in to continue.", 401);
		}
		const owner = authorize(sql, user.id);
		if (!owner) {
			return fail("Workspace unavailable", 403);
		}
		throttle(sql, "account:" + user.id, 120);
		const profileData = JSON.parse(user.profile);
		const subscription = service && sql("SELECT * FROM subscriptions WHERE owner=?").get(owner);
		const plan = service ? entitled(subscription, service.plan) : JSON.parse(env.QUOTAS || "{}");
		const usage = meter(storage, sql, owner, plan || {});
		if (enabled(env)) {
			tables(db);
			if (action === "/agents") {
				if (request.headers.get("Origin") !== issuer(env) || request.headers.has("Authorization")) {
					return fail("Browser session required", 403);
				}
				try {
					return reply(
						storage.transactionSync(() =>
							manage({ sql, db, owner, profile: profileData, usage, body, token, env }),
						),
					);
				} catch {
					return fail(
						"Request expired, already handled or conflicts with saved work. Refresh and review.",
						409,
					);
				}
			}
			if (action === "/revoke") {
				for (const row of sql("SELECT id FROM agent_grants WHERE owner=?").all(owner)) {
					disconnect(sql, row.id, owner);
				}
			}
		}
		if (action === "/revoke") {
			sql("DELETE FROM sessions WHERE owner=?").run(user.id);
			return reply({ ok: true });
		}
		if (action === "/export") {
			const history = sql("SELECT data FROM studio WHERE owner=?").get(owner);
			return reply({
				profile: profileData,
				usage: usage.report(),
				studio: JSON.parse(history?.data || "{}"),
				records: sql("SELECT record,stage,draft FROM prospects WHERE owner=?")
					.all(owner)
					.map((r) => ({ ...r, record: JSON.parse(r.record) })),
			});
		}
		if (action === "/clear") {
			if (body.confirm !== "CLEAR UNSAVED") {
				return fail("Confirmation required");
			}
			storage.transactionSync(() => {
				sql("DELETE FROM prospects WHERE owner=? AND stage='New'").run(owner);
				for (const table of ["memo", "discovery", "dismissed"]) {
					sql("DELETE FROM " + table + " WHERE owner=?").run(owner);
				}
			});
			return reply({ ok: true });
		}
		if (action === "/portal") {
			if (!service || !subscription) {
				return fail("Unavailable", 404);
			}
			const portal = await service.stripe.billingPortal.sessions.create({
				customer: subscription.customer,
			});
			return reply({ url: portal.url });
		}
		if (!plan && !["/workspace", "/dismiss", "/logout"].includes(action)) {
			return fail("Test subscription required", 403);
		}
		if (action === "/plan" || action === "/assess") {
			const data = await review({
				body,
				profile: profileData,
				owner,
				sql,
				hash,
				env,
				usage,
				action,
			});
			return data
				? reply({ ...data, usage: usage.report() })
				: fail("Refresh your own search results.", 404);
		}
		if (action === "/dismiss") {
			const id = z.string().min(1).max(150).parse(body.id);
			if (!sql("SELECT id FROM prospects WHERE owner=? AND id=?").get(owner, id)) {
				return fail("Unknown prospect.");
			}
			if (body.undo === true) {
				sql("DELETE FROM dismissed WHERE owner=? AND id=?").run(owner, id);
			} else {
				sql("INSERT OR IGNORE INTO dismissed VALUES(?,?)").run(owner, id);
			}
		}

		if (action === "/logout") {
			sql("DELETE FROM sessions WHERE token=?").run(token);
			return reply({ ok: true });
		}
		if (action === "/profile") {
			sql("UPDATE users SET profile=? WHERE id=?").run(JSON.stringify(profile.parse(body)), owner);
		} else if (action === "/search") {
			const params = criteria.strip().parse(body);
			if (/@|(?:\d[\s().+-]*){7}/.test(params.target + " " + params.city)) {
				return fail("Use a business category or name and location, without contact details.");
			}
			const key = hash(JSON.stringify(params));
			db.exec(
				"CREATE TABLE IF NOT EXISTS discovery(owner INTEGER PRIMARY KEY,query TEXT,at INTEGER,results TEXT)",
			);
			const recent = sql("SELECT * FROM discovery WHERE owner=?").get(owner);
			if (recent?.query === key && Date.now() - recent.at < 600_000) {
				return reply({ ...JSON.parse(recent.results), cached: true, usage: usage.report() });
			}
			let result;
			try {
				result = await discoverBatch(env, owner, usage, params);
			} catch (error) {
				if (error?.name === "Limit") {
					throw error;
				}
				return fail(
					error?.name === "SourceError"
						? error.message
						: "Source unavailable. Check your search and try again.",
					503,
				);
			}
			const add = sql(
				"INSERT INTO prospects VALUES(?,?,?,'New','') ON CONFLICT(owner,id) DO UPDATE SET record=excluded.record",
			);
			for (const lead of result.leads) {
				add.run(owner, lead.id, JSON.stringify(lead));
			}
			sql("INSERT OR REPLACE INTO discovery VALUES(?,?,?,?)").run(
				owner,
				key,
				Date.now(),
				JSON.stringify(result),
			);
			return reply({ ...result, usage: usage.report() });
		} else if (action === "/update") {
			const { id, draft } = z.object({ id: z.string(), draft: z.string().max(3000) }).parse(body);
			if (
				!sql(
					"UPDATE prospects SET draft=?,stage=CASE WHEN stage='New' THEN 'Saved' ELSE stage END WHERE owner=? AND id=?",
				).run(draft, owner, id).changes
			) {
				return fail("Unknown prospect.");
			}
		} else if (
			![
				"/workspace",
				"/dismiss",
				"/create",
				"/filter",
				"/forget",
				"/manual",
				"/bulk",
				"/sequence",
				"/run",
				"/event",
			].includes(action)
		) {
			return fail("Unknown action");
		}
		const currentProfile = JSON.parse(
			sql("SELECT profile FROM users WHERE id=?").get(owner).profile,
		);
		const state = storage.transactionSync(() =>
			studio(db, sql, owner, currentProfile, action, body),
		);
		if (state.error) {
			return fail(state.error);
		}
		const saved = sql("SELECT * FROM prospects WHERE owner=? AND stage!='New' ORDER BY rowid DESC")
			.all(owner)
			.map((r) => ({ ...JSON.parse(r.record), stage: r.stage, draft: r.draft }))
			.map((l) => ({ ...l, source: l.source || (l.manual ? "Manual" : "Demo sample") }));
		return reply({
			...state,
			profile: currentProfile,
			sources: env.SOURCES,
			agents: enabled(env),
			assistantMode:
				env.AI_ENABLED === "true" ? "Workers AI · review required" : "Simulated · rules only",
			usage: usage.report(),
			dismissed: sql("SELECT id FROM dismissed WHERE owner=?")
				.all(owner)
				.map((r) => r.id),
			saved,
			states,
		});
	} catch (error) {
		if (error?.name === "Limit") {
			return fail(error.message, 429);
		}
		return fail(
			error?.name === "ZodError" && error.issues?.length
				? "Check " + error.issues[0].path.join(".") + " — " + error.issues[0].message
				: "Unable to process request.",
		);
	}
}
