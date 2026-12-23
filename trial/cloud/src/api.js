import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import cities from "../../../lib/us-map-cities.json";
const states = [...new Set(cities.map((c) => c[1]))].sort((a, b) => a.localeCompare(b));
const field = z.string().trim().min(2).max(90);
const profile = z.object({ company: field, industry: field, targets: field, offer: field });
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
import { discover } from "./discovery";
let attempts = 0;
let minute = 0;
export async function handle(request, storage, invite) {
	const db = storage.sql;
	const headers = new Headers({ "Cache-Control": "no-store" });
	const reply = (value, status = 200) => Response.json(value, { headers, status });
	const fail = (error, status = 400) => reply({ error }, status);
	const sql = (statement) => ({
		get: (...args) => db.exec(statement, ...args).toArray()[0],
		all: (...args) => db.exec(statement, ...args).toArray(),
		run: (...args) => ({ changes: db.exec(statement, ...args).rowsWritten }),
	});
	db.exec(`CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,salt TEXT,pw BLOB,profile TEXT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,owner INTEGER,expires INTEGER);
CREATE TABLE IF NOT EXISTS prospects(owner INTEGER,id TEXT,record TEXT,stage TEXT,draft TEXT,PRIMARY KEY(owner,id));`);
	try {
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
		const now = Math.floor(Date.now() / 60_000);
		if (now !== minute) {
			attempts = 0;
			minute = now;
		}
		const body = JSON.parse(raw);
		const token = hash(
			request.headers.get("Cookie")?.match(/(?:^|; )trial=([a-f0-9]{64})\b/)?.[1] || "",
		);
		const user = sql(
			"SELECT users.id,profile FROM users JOIN sessions ON users.id=owner WHERE token=? AND expires>?",
		).get(token, Date.now());
		if (action === "/signup" || action === "/login") {
			if (++attempts > 30) {
				return fail("Please wait one minute.", 429);
			}
			const { email, password } = credentials.parse(body);
			let owner;
			if (action === "/signup") {
				if (!invite || body.code !== invite) {
					return fail("Check the invitation code.");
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
					return fail("Account exists. Please sign in.");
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
				"trial=" + key + "; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=86400",
			);
			return reply({ ok: true });
		}
		if (!user) {
			return fail("Sign in to continue.", 401);
		}
		const owner = user.id;
		if (action === "/logout") {
			sql("DELETE FROM sessions WHERE token=?").run(token);
			return reply({ ok: true });
		}
		if (action === "/profile") {
			sql("UPDATE users SET profile=? WHERE id=?").run(JSON.stringify(profile.parse(body)), owner);
		} else if (action === "/search") {
			const params = z
				.object({
					state: z.enum(["", ...states]),
					city: z.string().trim().max(80),
					zip: z
						.string()
						.regex(/^([0-9]{5})?$/)
						.optional(),
					target: field,
					source: z.enum(["directory", "registry"]).default("directory"),
					page: z.number().int().min(0).max(8).default(0),
				})
				.parse(body);
			const key = hash(JSON.stringify(params));
			db.exec(
				"CREATE TABLE IF NOT EXISTS discovery(owner INTEGER PRIMARY KEY,query TEXT,at INTEGER,results TEXT)",
			);
			const recent = sql("SELECT * FROM discovery WHERE owner=?").get(owner);
			if (recent?.query === key && Date.now() - recent.at < 600_000) {
				return reply(JSON.parse(recent.results));
			}
			let result;
			try {
				result = await discover(params);
			} catch (error) {
				return fail(error.message, 503);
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
			return reply(result);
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
		const profileData = JSON.parse(sql("SELECT profile FROM users WHERE id=?").get(owner).profile);
		const state = storage.transactionSync(() => studio(db, sql, owner, profileData, action, body));
		if (state.error) {
			return fail(state.error);
		}
		const saved = sql("SELECT * FROM prospects WHERE owner=? AND stage!='New' ORDER BY rowid DESC")
			.all(owner)
			.map((r) => ({ ...JSON.parse(r.record), stage: r.stage, draft: r.draft }))
			.map((l) => ({ ...l, source: l.source || (l.manual ? "Manual" : "Demo sample") }));
		return reply({
			...state,
			profile: profileData,
			saved,
			states,
		});
	} catch (error) {
		return fail(
			error?.name === "ZodError" && error.issues?.length
				? "Check " + error.issues[0].path.join(".") + " — " + error.issues[0].message
				: "Unable to process request.",
		);
	}
}
