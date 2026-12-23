import { exports, env } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import { suggestCriteria } from "../ui/pilot-criteria";
import { z } from "zod";
const message = z.object({ subject: z.string(), body: z.string() });
const scope = z.object({
	profile: z.object({ company: z.string() }),
	saved: z.array(z.object({ id: z.string(), draft: z.string(), stage: z.string() })),
	campaigns: z.array(
		z.object({
			id: z.string(),
			sequence: z.array(z.object({ A: message, B: message })),
			members: z.array(z.object({ id: z.string() })),
		}),
	),
	events: z.array(z.object({ kind: z.string(), body: z.string().optional() })),
});

it("proposes only supported search fields without inventing evidence", () => {
	const cities = [
		["Fairfax", "VA"],
		["Fairfax", "CA"],
		["Denver", "CO"],
	];
	const current = {
		target: "Hotels",
		state: "",
		city: "",
		zip: "",
		exclude: "Chain",
		source: "registry",
	};
	expect(
		suggestCriteria("Find dentists near Fairfax, VA", "Dentists, Hotels", cities, current),
	).toEqual({
		target: "Dentists",
		state: "VA",
		city: "Fairfax",
		zip: "",
		exclude: "Chain",
		source: "directory",
	});
	expect(
		suggestCriteria("Find independent dentists near 22030", "Dentists", cities, current),
	).toEqual({
		target: "Dentists",
		state: "",
		city: "",
		zip: "22030",
		exclude: "Chain",
		source: "directory",
	});
	expect(suggestCriteria("Find dentists near Nonexistent", "Dentists", cities, current).city).toBe(
		"",
	);
});

it("keeps the actual owner-scoped workspace and campaign flow intact", async () => {
	const stamp = crypto.randomUUID();
	const origin = "https://example.com";
	let cookie = "";
	const call = async (path: string, body: object = {}, status = 200) => {
		const response = await exports.default.fetch(origin + "/" + path, {
			method: "POST",
			headers: { "Content-Type": "application/json", "X-Trial": "1", Cookie: cookie },
			body: JSON.stringify(body),
		});
		const data = await response.json();
		expect(response.status, path + ": " + JSON.stringify(data)).toBe(status);
		cookie = response.headers.get("Set-Cookie")?.split(";")[0] || cookie;
		return data;
	};
	const profile = {
		email: stamp + "@example.org",
		password: "local-" + stamp,
		code: env.INVITE,
		company: "Cedar & Co",
		industry: "Marketing",
		targets: "Dentists",
		offer: "Business marketing",
	};
	await call("workspace", {}, 401);
	await call("signup", profile);
	let w = scope.parse(await call("workspace"));
	expect(w.profile.company).toBe("Cedar & Co");
	await call("filter", {
		query: {
			target: "Dentists",
			state: "VA",
			city: "Fairfax",
			zip: "",
			exclude: "",
			source: "directory",
		},
	});
	w = scope.parse(
		await call("manual", {
			company: "Example Dental",
			contact: "Avery",
			email: "avery@example.org",
			phone: "",
			target: "Dentists",
			city: "Fairfax",
			state: "VA",
		}),
	);
	const id = w.saved[0].id,
		campaign = w.campaigns[0].id;
	w = scope.parse(await call("update", { id, draft: "Test personal message." }));
	expect(w.saved[0].draft).toBe("Test personal message.");
	w.campaigns[0].sequence[1].B.subject = "Follow-up for {{company}}";
	await call("sequence", { campaign, sequence: w.campaigns[0].sequence });
	w = scope.parse(await call("bulk", { campaign, ids: [id] }));
	expect(w.campaigns[0].members).toHaveLength(1);
	w = scope.parse(await call("run", { campaign }));
	expect(w.events[0].kind).toBe("Sent");
	expect(w.events[0].body).toBe("Test personal message.");
	w = scope.parse(await call("event", { campaign, id, kind: "Replied" }));
	expect(w.saved[0].stage).toBe("Replied");
	await call("run", { campaign, advance: true });
	w = scope.parse(await call("run", { campaign }));
	expect(w.events.filter((e) => e.kind === "Sent")).toHaveLength(1);
	await call("logout");
	cookie = "";
	await call("signup", { ...profile, email: "b-" + stamp + "@example.org" });
	expect(scope.parse(await call("workspace")).saved).toHaveLength(0);
	await call("update", { id, draft: "Cannot access other account." }, 400);
});
