// Synthetic local test provider. No real businesses, geocoding requests or registry calls.
export async function fixtures(q, charge) {
	charge("source");
	const registry = q.source === "registry";
	const city = q.city || { CO: "Denver", NY: "Albany", VA: "Fairfax" }[q.state] || "Denver";
	const [lat, lng] = city === "Fairfax" ? [38.846, -77.306] : [39.74, -104.99];
	const category = q.target.toLowerCase().replace(/s$/, "");
	const leads = ["Juniper", "Bayview", "Aspen", "Hazel", "River", "Pine", "Cedar", "Mountain"].map(
		(n, i) => ({
			id: ["fixture", q.source, q.state, city, category, i].join("-").slice(0, 98) + i,
			company: n + " " + q.target + " (fictional)",
			category: registry ? "LLC" : i === 7 ? "" : category,
			source: "Local fixture",
			city,
			state: q.state || "CO",
			lat: lat + i * 0.004,
			lng: lng + i * 0.003,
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
