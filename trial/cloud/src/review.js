import { z } from "zod";
import { assist, workersAI } from "./assistant";
import { bounded } from "./limits";
export async function review({ body, profile, owner, sql, hash, env, usage, action, snapshot }) {
	const task = action === "/plan" ? "plan" : "assessment";
	const objective = z
		.string()
		.trim()
		.max(140)
		.parse(body.objective || profile.objective || "Start a conversation");
	let context;
	if (task === "plan") {
		context = { brief: z.string().trim().min(4).max(400).parse(body.brief) };
	} else {
		const ids = z.array(z.string().min(1).max(150)).min(1).max(50).parse(body.ids);
		const latest = sql("SELECT results FROM discovery WHERE owner=?").get(owner);
		const batch = snapshot || JSON.parse(latest?.results || "{}");
		const leads = [...new Set(ids)].map((id) => batch.leads?.find((l) => l.id === id));
		if (!batch.criteria || leads.some((l) => !l)) {
			return null;
		}
		context = { leads, criteria: batch.criteria };
	}
	const provider = workersAI(env);
	const key = hash(JSON.stringify([task, profile, context, objective, provider?.model]));
	const cached = sql("SELECT value FROM memo WHERE owner=? AND key=? AND expires>?").get(
		owner,
		key,
		Date.now(),
	);
	if (cached) {
		return { ...JSON.parse(cached.value), cached: true };
	}
	return bounded(owner, async () => {
		usage.charge("assistant");
		const answer = await assist({
			task,
			profile,
			objective,
			...context,
			provider,
			reserve: () => usage.charge("ai", 4000),
		});
		sql("DELETE FROM memo WHERE expires<=?").run(Date.now());
		sql("INSERT OR REPLACE INTO memo VALUES(?,?,?,?)").run(
			owner,
			key,
			Date.now() + 600_000,
			JSON.stringify(answer),
		);
		return answer;
	});
}
