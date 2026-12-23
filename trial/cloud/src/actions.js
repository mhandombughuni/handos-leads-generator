// Closed set of workspace actions. No external navigation or delivery capability.
const destinations = [
	[
		/saved (?:leads|prospects|businesses)|pipeline|add (?:a )?lead/i,
		1,
		"Saved leads",
		"Open a company to edit its draft, or use Add lead to enter a business.",
	],
	[
		/sequences?|templates?|a\/b/i,
		3,
		"Sequences",
		"Choose a campaign, edit the steps and preview both variants.",
	],
	[
		/analytics|performance|reports?|statistics/i,
		4,
		"Analytics",
		"Choose a campaign and date range to review simulated outcomes.",
	],
	[
		/campaigns?|enrollment/i,
		2,
		"Campaigns",
		"Review enrollment and simulated activity for your campaign.",
	],
	[
		/profile|settings|my data|usage|quota|sign out everywhere/i,
		5,
		"Company profile",
		"Update your offer and preferred market, review usage or export your data.",
	],
	[
		/map|filters?|directory|search page|prospecting (?:page|tab)/i,
		0,
		"Prospecting",
		"Choose a location on the map or enter a city, state or ZIP in the filters.",
	],
];
export function actionFor(text) {
	const draft =
		/\b(?:re[- ]?draft|re[- ]?write|shorten|revise|polish|compose|draft|write|edit|improve|make)\b/i.test(
			text,
		) &&
		/\b(?:e-?mails?|messages?|drafts?|outreach|pitch|intro|notes?|shorter|warmer)\b/i.test(text);
	if (draft) {
		const style = /short|concise|brief/i.test(text)
			? "Shorter"
			: /warm|friendly|casual/i.test(text)
				? "Warmer"
				: /formal|professional/i.test(text)
					? "Formal"
					: /follow[ -]?up/i.test(text)
						? "Follow-up"
						: "Direct";
		return { style };
	}
	const destination = destinations.find(([pattern]) => pattern.test(text));
	if (
		destination &&
		(/\b(?:where|how|open|view|take|navigate|go|show|access|edit|change|update|see|export|find my|check|bring)\b/i.test(
			text,
		) ||
			text.split(/\s+/).length <= 3)
	) {
		const [, tab, title, hint] = destination;
		return { tab, title, hint };
	}
	if (
		/^(?:help|tour|how (?:do i|can i) (?:use|navigate) (?:this|the) (?:app|platform|studio))\??$/i.test(
			text,
		)
	) {
		return { tour: destinations.map(([, tab, title, hint]) => ({ tab, title, hint })) };
	}
	return null;
}
export function shortlistRequest(text, profile) {
	const match = text.match(
		/^(?:(?:please|can you|could you|i need|i want|i'd like|i’d like|pull|put together|build|create|show|find|give|get|suggest|recommend|me|a|the|suggested|top|best|local|of|\d+)\s+)*(?:short\s?lists?|lists?|leads|prospects|matches|recommendations)\s+(.*)$/i,
	);
	if (
		!match &&
		!/^(?:suggest|recommend|pull|find (?:the )?top|(?:find|show|give me|get) \d+)\s+.*\b(?:in|near|from|around)\s+/i.test(
			text,
		)
	) {
		return null;
	}
	let terms = (
		match?.[1] || text.replace(/^(?:suggest|recommend|pull|find|show|give me|get)\s+/i, "")
	)
		.replace(/^(?:of |for |the |top |best |\d+ |suggested |local )+/i, "")
		.replace(/\bfrom\s+/i, "in ")
		.replace(/[?.!]+$/, "");
	terms = terms.replace(/^(?:prospects|leads|businesses|clients)\s+(?=in |near |around )/i, "");
	if (/^(?:in|near|around|within|across) /i.test(terms)) {
		terms = profile.targets.split(",")[0].trim() + " " + terms;
	}
	const count = text.match(/\b(\d{1,2})\s+/)?.[1];
	return { brief: "Find " + terms, limit: Math.min(50, Math.max(1, Number(count) || 6)) };
}
