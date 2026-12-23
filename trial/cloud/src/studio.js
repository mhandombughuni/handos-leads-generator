import { z } from "zod";
import { scoreAudit } from "../../../lib/audit";
import { experiment, steps, templates, merge, stops } from "../shared";
export function enrich(l) {
	const n = Number.parseInt(l.id.slice(0, 7), 16);
	const flag = (i) => Boolean(n & (1 << i));
	const signals = {
		hasWebsite: n % 5 !== 0,
		https: flag(1),
		mobile: flag(2),
		clearCTA: flag(3),
		intakeForm: flag(4),
		booking: flag(5),
		integratedWorkflow: flag(6),
		staleDesign: flag(7),
	};
	const audit = scoreAudit(signals);
	return {
		...l,
		audit,
		signals,
		size: ["1–10", "11–50", "51–200", "201+"][n % 4],
		role: ["Owner", "Operations director", "General manager"][n % 3],
	};
}
const name = z.string().trim().min(1).max(100);
const text = z.string().trim().min(1).max(2400);
const template = z.object({ subject: name, body: text });
const query = z.object({
	target: name,
	state: z.string().max(2),
	city: z.string().max(80),
	zip: z.string().max(5),
	exclude: z.string().max(150),
	size: z.string().max(12),
});
const day = 86_400_000;
const make = (title) => ({ id: crypto.randomUUID(), title, sequence: templates(), members: [] });
export function studio(db, sql, owner, profile, action, body) {
	db.exec("CREATE TABLE IF NOT EXISTS studio(owner INTEGER PRIMARY KEY, data TEXT)");
	const state = JSON.parse(
		sql("SELECT data FROM studio WHERE owner=?").get(owner)?.data || "null",
	) || { campaigns: [make("New prospects")], events: [], queries: [], offset: 0 };
	const { campaigns, events, queries } = state;
	state.stoppedEmails ??= {};
	const now = Date.now() + state.offset * day;
	const campaign = campaigns.find((c) => c.id === body.campaign);
	const get = (id) => sql("SELECT * FROM prospects WHERE owner=? AND id=?").get(owner, id);
	const stage = (id, s) =>
		sql("UPDATE prospects SET stage=? WHERE owner=? AND id=?").run(s, owner, id);
	const saved = (id) => {
		const row = get(id);
		if (!row) {
			throw Error("Unknown lead");
		}
		if (row.stage === "New") {
			stage(id, "Saved");
		}
		return row;
	};
	function record(c, m, kind, message = {}) {
		events.unshift({
			id: m.id,
			campaign: c.id,
			variant: m.variant,
			step: m.sent,
			at: now,
			kind,
			...message,
		});
	}
	function send(c, m) {
		const row = get(m.id);
		if (!row || stops.includes(row.stage) || m.stopped || m.sent >= 3 || m.due > now) {
			return;
		}
		const l = JSON.parse(row.record),
			t = c.sequence[m.sent][m.variant];
		const message = {
			subject: merge(t.subject, l, profile),
			body: !m.sent && row.draft ? row.draft : merge(t.body, l, profile),
		};
		m.sent++;
		m.due = m.sent < 3 ? now + (steps[m.sent] - steps[m.sent - 1]) * day : null;
		record(c, m, "Sent", message);
		stage(m.id, "Contacted");
	}
	if (action === "/create") {
		campaigns.push(make(name.parse(body.title)));
	}
	if (action === "/sequence") {
		campaign.sequence = z
			.array(z.object({ A: template, B: template }))
			.length(3)
			.parse(body.sequence);
	}
	if (action === "/filter") {
		state.queries = [
			query.parse(body.query),
			...queries.filter((q) => JSON.stringify(q) !== JSON.stringify(body.query)),
		].slice(0, 20);
	}
	if (action === "/forget") {
		queries.splice(z.number().int().nonnegative().parse(body.index), 1);
	}
	if (action === "/manual") {
		const lead = z
			.object({
				company: name,
				contact: name,
				email: z.string().email().max(200),
				city: name,
				state: z.string().length(2),
				target: name,
			})
			.parse(body);
		const id = crypto.randomUUID().replaceAll("-", "").slice(0, 20);
		sql("INSERT INTO prospects VALUES(?,?,?,'Saved','')").run(
			owner,
			id,
			JSON.stringify({ ...lead, id, manual: true }),
		);
	}
	if (action === "/bulk") {
		const ids = [...new Set(z.array(name).min(1).max(100).parse(body.ids))];
		const rows = ids.map((id) => get(id));
		if (rows.some((r) => !r)) {
			return { error: "Unknown lead." };
		}
		if (
			body.remove &&
			ids.some(
				(id) =>
					campaigns.some((c) => c.members.some((m) => m.id === id)) ||
					stops.includes(get(id).stage),
			)
		) {
			return { error: "Campaign history and stopped contacts must be retained." };
		}
		if (body.campaign && !campaign) {
			return { error: "Choose a campaign." };
		}
		const winner = campaign && experiment(events.filter((e) => e.campaign === campaign.id)).winner;
		for (const id of ids) {
			if (body.remove) {
				stage(id, "New");
				continue;
			}
			const row = saved(id);
			const stop = state.stoppedEmails[JSON.parse(row.record).email.toLowerCase()];
			if (stop) {
				stage(id, stop);
				continue;
			}
			if (!campaign || stops.includes(row.stage) || campaign.members.some((m) => m.id === id)) {
				continue;
			}
			const variant = winner
				? Math.random() < 0.8
					? winner
					: winner === "A"
						? "B"
						: "A"
				: campaign.members.length % 2
					? "B"
					: "A";
			campaign.members.push({ id, variant, sent: 0, due: now });
		}
	}
	if (action === "/run") {
		if (!campaign) {
			return { error: "Choose a campaign." };
		}
		if (body.advance) {
			const pending = campaign.members.filter((m) => !m.stopped && m.sent < 3);
			if (pending.length) {
				state.offset += Math.max(
					0,
					Math.ceil((Math.min(...pending.map((m) => m.due)) - now) / day),
				);
			}
		} else {
			for (const m of campaign.members) {
				send(campaign, m);
			}
		}
	}
	if (action === "/event") {
		const kind = z.enum(["Opened", "Clicked", ...stops]).parse(body.kind);
		const m = campaign?.members.find((x) => x.id === body.id);
		if (!m?.sent || (m.stopped && !(m.stopped === "Replied" && kind === "Booked"))) {
			return { error: "Choose a delivered message." };
		}
		if (
			!events.some(
				(e) => e.id === m.id && e.campaign === campaign.id && e.step === m.sent && e.kind === kind,
			)
		) {
			record(campaign, m, kind);
		}
		if (stops.includes(kind)) {
			const email = JSON.parse(get(m.id).record).email.toLowerCase();
			state.stoppedEmails[email] = kind;
			for (const c of campaigns) {
				for (const other of c.members) {
					if (JSON.parse(get(other.id).record).email.toLowerCase() === email) {
						other.stopped = kind;
						stage(other.id, kind);
					}
				}
			}
		}
	}
	const data = JSON.stringify(state);
	if (new TextEncoder().encode(data).length > 1_700_000) {
		throw Error("Trial full");
	}
	sql("INSERT OR REPLACE INTO studio VALUES(?,?)").run(owner, data);
	return { ...state, clock: Date.now() + state.offset * day };
}
