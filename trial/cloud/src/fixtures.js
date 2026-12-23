import cities from "../../../lib/us-map-cities.json";
import metros from "./metros.json";
// Synthetic local test provider. No real businesses, geocoding requests or registry calls.
export async function fixtures(q, charge) {
	if (q.source === "registry" && !["CO", "NY"].includes(q.state)) {
		throw Error("Unsupported state");
	}
	charge("source");
	const registry = q.source === "registry";
	const city = q.city || metros[q.state] || "Denver";
	const center = cities.find(
		(c) => c[0].toLowerCase() === city.toLowerCase() && (!q.state || q.state === c[1]),
	);
	const category = q.target.toLowerCase().replace(/s$/, "");
	const leads = ["Juniper", "Bayview", "Aspen", "Hazel", "River", "Pine", "Cedar", "Mountain"].map(
		(n, i) => ({
			id: ["fixture", q.source, q.state, city, category, i].join("-").slice(0, 98) + i,
			company: n + " " + q.target + " (fictional)",
			category: registry ? "LLC" : i === 7 ? "" : category,
			source: "Local fixture",
			city,
			state: q.state || center?.[1] || "",
			lat: center && center[2] + i * 0.004,
			lng: center && center[3] + i * 0.003,
			zip: q.zip,
			registration: registry ? "TEST-" + i : "",
			target: q.target,
			contact: "",
			email: i % 2 ? "" : n + "@example.invalid",
			phone: "",
			url: "",
		}),
	);
	return { summary: "Local fixtures · fictional records only", leads, more: false };
}
