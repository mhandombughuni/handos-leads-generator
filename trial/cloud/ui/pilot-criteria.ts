// Rule-based suggestions only. No unsupported ownership, intent, or fit fields.
type SearchCriteria = {
	target: string;
	state: string;
	city: string;
	zip: string;
	exclude: string;
	source: string;
};
export function suggestCriteria(
	prompt: string,
	targets: string,
	cities: ReadonlyArray<ReadonlyArray<string | number>>,
	current: SearchCriteria,
) {
	const words = prompt.trim();
	const normalized = words.toLowerCase();
	const segments = targets
		.split(",")
		.map((s) => s.trim())
		.filter(Boolean);
	const quoted = words.match(/"([^"]{2,90})"/);
	const matching = segments.find((s) => normalized.includes(s.toLowerCase()));
	const place = words
		.match(
			/\b(?:near|in|around)\s+([^,;.!?]+?)(?=\s+(?:that|who|with|for|and|within|offering)\b|[,;.!?]|$)/i,
		)?.[1]
		?.trim();
	const zip = words.match(/\b\d{5}\b/)?.[0] || "";
	const inferredCategory = words
		.match(
			/^\s*(?:find|search for|show me|look for)\s+(.+?)(?=\s+(?:near|in|around|that|who|with|for)\b|[,;.!?]|$)/i,
		)?.[1]
		?.trim()
		.replace(/^(?:independently owned|independent|owner[- ]owned|local|all)\s+/i, "");
	const candidates = place
		? cities.filter((c) => String(c[0]).toLowerCase() === place.toLowerCase())
		: [];
	const distinct = [...new Set(candidates.map((c) => String(c[1])))];
	const explicitState = words.match(/(?:,\s*|\bin\s+)([A-Z]{2})(?:\b|$)/)?.[1];
	const state =
		explicitState && cities.some((c) => c[1] === explicitState)
			? explicitState
			: distinct.length === 1
				? distinct[0]
				: "";
	return {
		...current,
		source: "directory",
		target: (quoted
			? '"' + quoted[1] + '"'
			: matching || inferredCategory || current.target || segments[0] || ""
		).slice(0, 90),
		city: zip ? "" : candidates.length ? String(candidates[0][0]) : "",
		state: zip ? "" : state,
		zip,
	};
}
