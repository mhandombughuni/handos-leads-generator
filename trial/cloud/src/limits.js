import { z } from "zod";
const integer = z.number().int().min(0).max(100_000_000);
export const quotas = z.strictObject({
	search: integer.default(40),
	agent: integer.default(100),
	source: integer.default(70),
	assistant: integer.default(40),
	ai: integer.default(12),
	enrichment: integer.default(0),
	budget: integer.default(0),
	globalBudget: integer.default(0),
});
export class Limit extends Error {
	name = "Limit";
}
export function setup(db) {
	db.exec(`CREATE TABLE IF NOT EXISTS memberships(identity INTEGER PRIMARY KEY,workspace INTEGER NOT NULL,role TEXT NOT NULL,enabled INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS usage(day TEXT,owner INTEGER,kind TEXT,count INTEGER,cost INTEGER,PRIMARY KEY(day,owner,kind));
 CREATE TABLE IF NOT EXISTS throttle(subject TEXT PRIMARY KEY,minute INTEGER,count INTEGER);
 CREATE TABLE IF NOT EXISTS memo(owner INTEGER,key TEXT,expires INTEGER,value TEXT,PRIMARY KEY(owner,key));
 CREATE TABLE IF NOT EXISTS studio(owner INTEGER PRIMARY KEY,data TEXT);
 CREATE TABLE IF NOT EXISTS discovery(owner INTEGER PRIMARY KEY,query TEXT,at INTEGER,results TEXT);
 CREATE TABLE IF NOT EXISTS dismissed(owner INTEGER,id TEXT,PRIMARY KEY(owner,id));`);
}
export function authorize(sql, id) {
	sql("INSERT OR IGNORE INTO memberships VALUES(?,?,'owner',1)").run(id, id);
	// Existing owner IDs are preserved. Team activation needs an explicit ACL migration.
	return sql(
		"SELECT workspace FROM memberships WHERE identity=? AND workspace=? AND enabled=1 AND role='owner'",
	).get(id, id)?.workspace;
}
export function throttle(sql, subject, max) {
	const now = Math.floor(Date.now() / 60_000);
	sql("DELETE FROM throttle WHERE minute<?").run(now - 1);
	const row = sql(
		"INSERT INTO throttle VALUES(?,?,1) ON CONFLICT(subject) DO UPDATE SET count=CASE WHEN minute=excluded.minute THEN count+1 ELSE 1 END,minute=excluded.minute RETURNING count",
	).get(subject, now);
	if (row.count > max) {
		throw new Limit("Too many requests. Try again in a minute.");
	}
}
export function meter(storage, sql, owner, policy) {
	const limits = quotas.parse(policy);
	const day = new Date().toISOString().slice(0, 10);
	const report = () => ({
		day,
		limits: { ...limits, globalBudget: undefined },
		totals: sql("SELECT kind,count,cost FROM usage WHERE owner=? AND day=?").all(owner, day),
	});
	function charge(kind, cost = 0) {
		storage.transactionSync(() => {
			const current =
				sql("SELECT count FROM usage WHERE day=? AND owner=? AND kind=?").get(day, owner, kind)
					?.count || 0;
			if (current >= limits[kind]) {
				throw new Limit("Daily " + kind + " limit reached. Try again after midnight UTC.");
			}
			if (cost) {
				const total = sql(
					"SELECT SUM(cost) AS total,SUM(CASE WHEN owner=? THEN cost ELSE 0 END) AS mine FROM usage WHERE day=?",
				).get(owner, day);
				if (
					(total.total || 0) + cost > limits.globalBudget ||
					(total.mine || 0) + cost > limits.budget
				) {
					throw new Limit("AI budget reached. No model request was made.");
				}
			}
			sql(
				"INSERT INTO usage VALUES(?,?,?,1,?) ON CONFLICT(day,owner,kind) DO UPDATE SET count=count+1,cost=cost+excluded.cost",
			).run(day, owner, kind, cost);
		});
	}
	return { charge, report };
}
const running = new Set();
export async function bounded(owner, fn) {
	if (running.has(owner) || running.size >= 4) {
		throw new Limit("A lookup is already running. Retry shortly.");
	}
	running.add(owner);
	try {
		return await fn();
	} finally {
		running.delete(owner);
	}
}
