// Keep draft text in the current browser. No recipient data goes to a model.
export function redraft(original, lead, profile, style) {
	const name = lead.company;
	const body = original
		.trim()
		.replace(/^(?:hello|dear|hi|hey)\b[^\n]{0,150}\n+/i, "")
		.replace(
			/\n+(?:best|thanks|regards|sincerely|thank you|kind regards|warm regards)[,!]?\s*\n[\s\S]*$/i,
			"",
		)
		.trim();
	const summary = body.split(/(?<=[.!?])\s+|\n+/).filter(Boolean);
	const main =
		summary.find((s) => !/^I[’']m with /i.test(s) && !s.endsWith("?")) ||
		summary[0] ||
		"We offer " + profile.offer + ".";
	const question = summary.find((s) => s.endsWith("?")) || "Would a brief conversation be useful?";
	const greeting = style === "Formal" ? "Dear" : style === "Warmer" ? "Hi" : "Hello";
	const closing =
		style === "Formal" ? "Kind regards" : style === "Warmer" ? "Warm regards" : "Best";
	const content = {
		Shorter: main + (main === question ? "" : " " + question),
		Warmer: "I hope your week is going well. " + (body || main) + "\n\nThanks for considering it.",
		Formal:
			"I am contacting you on behalf of " +
			profile.company +
			" regarding " +
			profile.offer +
			".\n\n" +
			(body || main),
		"Follow-up":
			"Is " +
			profile.offer +
			" still worth exploring for your team?\n\n" +
			main +
			" If the timing is off, I’m happy to leave it here.",
		Direct:
			question +
			"\n\n" +
			(summary.filter((s) => s !== question).join(" ") || "We offer " + profile.offer + "."),
	}[style];
	return (
		greeting + " " + name + " team,\n\n" + content + "\n\n" + closing + ",\n" + profile.company
	);
}
