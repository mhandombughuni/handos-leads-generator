import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { studio } from "./studio";
export const issuer = (env) =>
	env.STAGE === "demo"
		? "https://handos-prospect-trial.handostech.workers.dev"
		: "http://localhost:8794";

export const scopes = ["profile", "search", "draft", "save", "analytics"];
export const enabled = (env) =>
	env.AGENTS === "true" &&
	((env.STAGE === "local" && env.SOURCES === "fixtures") ||
		(env.STAGE === "demo" && env.SOURCES === "public")) &&
	env.STRIPE_TEST !== "true" &&
	env.AI_ENABLED !== "true";
export const digest = (s) => createHash("sha256").update(s).digest("base64url");
export const secret = () => randomBytes(32).toString("base64url");
export const currentDay = () => new Date().toISOString().slice(0, 10);
export function tables(db) {
	db.exec(`CREATE TABLE IF NOT EXISTS agent_clients(id TEXT PRIMARY KEY,name TEXT,redirect TEXT,until INTEGER);
CREATE TABLE IF NOT EXISTS agent_requests(id TEXT PRIMARY KEY,context TEXT,until INTEGER);
CREATE TABLE IF NOT EXISTS agent_grants(id TEXT PRIMARY KEY,owner INTEGER,client TEXT,name TEXT,permissions TEXT,code TEXT UNIQUE,context TEXT,token TEXT UNIQUE,until INTEGER,revoked INTEGER DEFAULT 0,last INTEGER);
CREATE TABLE IF NOT EXISTS agent_events(id TEXT PRIMARY KEY,owner INTEGER,grantId TEXT,tool TEXT,at INTEGER,status TEXT,requestKey TEXT,signature TEXT,data TEXT,UNIQUE(grantId,requestKey));
CREATE INDEX IF NOT EXISTS agent_feed ON agent_events(owner,at);
CREATE TABLE IF NOT EXISTS agent_usage(grantId TEXT,day TEXT,calls INTEGER,PRIMARY KEY(grantId,day));`);
}
export function active(sql, id, owner) {
	return sql(
		"SELECT * FROM agent_grants WHERE id=? AND owner=? AND token IS NOT NULL AND revoked=0 AND until>?",
	).get(id, owner, Date.now());
}
export function disconnect(sql, id, owner) {
	sql("UPDATE agent_grants SET revoked=1,token=NULL,code=NULL WHERE id=? AND owner=?").run(
		id,
		owner,
	);
	sql(
		"UPDATE agent_events SET status='revoked' WHERE grantId=? AND owner=? AND status='pending'",
	).run(id, owner);
}
export function manage({ sql, db, owner, profile, usage, body, token, env }) {
	const origin = issuer(env),
		audience = origin + "/mcp";
	const now = Date.now();
	sql(
		"UPDATE agent_events SET status='expired' WHERE owner=? AND status='pending' AND (at<? OR grantId IN (SELECT id FROM agent_grants WHERE until<=?))",
	).run(owner, now - 900_000, now);
	const { op, id } = body;
	if (op === "consent" || op === "decide") {
		const key = digest(z.string().length(43).parse(id));
		const r = sql("SELECT * FROM agent_requests WHERE id=? AND until>?").get(key, now);
		if (!r) {
			throw Error();
		}
		const a = JSON.parse(r.context);
		if (a.session && a.session !== token) {
			throw Error();
		}
		if (op === "consent") {
			a.session = token;
			sql("UPDATE agent_requests SET context=? WHERE id=?").run(JSON.stringify(a), key);
			return { name: a.name, permissions: a.permissions, redirect: a.redirect };
		}
		sql("DELETE FROM agent_requests WHERE id=?").run(key);
		const url = new URL(a.redirect);
		url.searchParams.set("state", a.state);
		url.searchParams.set("iss", origin);
		if (body.allow === true) {
			if (a.session !== token) {
				throw Error();
			}
			const allowed = z.array(z.enum(scopes)).min(1).max(scopes.length).parse(body.permissions);
			if (!allowed.every((s) => a.permissions.includes(s))) {
				throw Error();
			}
			const code = secret();
			sql(
				"INSERT INTO agent_grants(id,owner,client,name,permissions,code,context,until) VALUES(?,?,?,?,?,?,?,?)",
			).run(
				crypto.randomUUID(),
				owner,
				a.client,
				a.name,
				allowed.join(" "),
				digest(code),
				JSON.stringify({ redirect: a.redirect, challenge: a.challenge, audience }),
				now + 60_000,
			);
			url.searchParams.set("code", code);
		} else {
			url.searchParams.set("error", "access_denied");
		}
		return { redirect: url.href };
	}
	if (op === "disconnect") {
		disconnect(sql, z.uuid().parse(id), owner);
	}
	if (op === "approve" || op === "reject") {
		const row = sql("SELECT * FROM agent_events WHERE owner=? AND id=? AND status='pending'").get(
			owner,
			z.uuid().parse(id),
		);
		if (!row || !active(sql, row.grantId, owner)) {
			throw Error();
		}
		const data = JSON.parse(row.data);
		let outcome = "rejected";
		if (op === "approve") {
			const invoke = (action, input) => {
				const result = studio(db, sql, owner, profile, action, input);
				if (result.error) {
					throw Error();
				}
				return result;
			};
			const ids = data.leads.map((l) => l.id);
			for (const l of data.leads) {
				sql("INSERT OR IGNORE INTO prospects VALUES(?,?,?,'New','')").run(
					owner,
					l.id,
					JSON.stringify(l),
				);
				const existing = sql("SELECT record FROM prospects WHERE owner=? AND id=?").get(
					owner,
					l.id,
				);
				if (JSON.stringify(l) !== existing.record) {
					throw Error();
				}
			}
			if (data.sequence) {
				const created = invoke("/create", { title: data.title }).campaigns.at(-1);
				data.campaign = created.id;
				invoke("/sequence", { campaign: created.id, sequence: data.sequence });
			}
			invoke("/bulk", { ids, campaign: data.campaign });
			for (const item of data.drafts || []) {
				if (
					!sql("UPDATE prospects SET draft=? WHERE owner=? AND id=? AND draft=''").run(
						item.draft,
						owner,
						item.id,
					).changes
				) {
					throw Error();
				}
			}
			outcome = "approved";
		}
		sql("UPDATE agent_events SET status=?,data=? WHERE owner=? AND id=?").run(
			outcome,
			JSON.stringify(data),
			owner,
			id,
		);
	}
	if (op === "result") {
		const row = sql("SELECT data,status FROM agent_events WHERE owner=? AND id=?").get(
			owner,
			z.uuid().parse(id),
		);
		if (!row?.data) {
			throw Error();
		}
		const result = JSON.parse(row.data);
		if (!result.leads) {
			throw Error();
		}
		if (row.status === "found" || row.status === "read") {
			for (const lead of result.leads) {
				sql("INSERT OR IGNORE INTO prospects VALUES(?,?,?,'New','')").run(
					owner,
					lead.id,
					JSON.stringify(lead),
				);
			}
			sql("INSERT OR REPLACE INTO discovery VALUES(?,?,?,?)").run(
				owner,
				"agent:" + id,
				result.retrievedAt,
				JSON.stringify(result),
			);
		}
		return result;
	}
	const grants = sql(
		"SELECT g.id,g.name,g.permissions,g.last,g.until,g.revoked,COALESCE(u.calls,0) calls FROM agent_grants g LEFT JOIN agent_usage u ON u.grantId=g.id AND u.day=? WHERE owner=? ORDER BY g.rowid DESC",
	).all(currentDay(), owner);
	const events = sql(
		"SELECT e.id,e.tool,e.at,e.status,g.name,e.data FROM agent_events e JOIN agent_grants g ON g.id=e.grantId WHERE e.owner=? AND g.owner=? AND (e.status='pending' OR e.at>?) ORDER BY (e.status='pending') DESC,e.at DESC LIMIT 200",
	).all(owner, owner, now - 86_400_000);
	return {
		now,
		grants,
		usage: usage.report(),
		cap: Number(env.AGENT_CAP),
		events: events.map(({ data, ...e }) => {
			const v = JSON.parse(data || "{}");
			return {
				...e,
				count: v.leads?.length,
				campaign: v.campaign,
				preview: e.status === "pending" ? v : undefined,
			};
		}),
	};
}
