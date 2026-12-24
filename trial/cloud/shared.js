export const steps = [0, 3, 7];
export const stops = ["Replied", "Booked", "Bounced", "Unsubscribed"];
export function templates() {
	return steps.map((day, i) =>
		Object.fromEntries(
			["A", "B"].map((v) => [
				v,
				{
					subject: (v === "A"
						? [
								"A question for {{company}}",
								"Following up on {{offer}}",
								"Should I close the loop?",
							]
						: [
								"{{offer}} in {{city}}",
								"A quick idea for {{company}}",
								"One last note for {{first_name}}",
							]
					)[i],
					body:
						"Hi {{first_name}},\n\n" +
						(v === "A"
							? [
									"I’m with {{sender}}. We offer {{offer}} for {{target}}. How does your team in {{city}} handle this today?",
									"Following up on my note about {{offer}}. Could I send a short outline tailored to {{company}}?",
									"Would it be useful to revisit {{offer}} next quarter? If the timing is off, I’ll leave it here.",
								]
							: [
									"Is {{offer}} on the agenda at {{company}}? Our team at {{sender}} works with {{target}}. Would a short call be useful?",
									"Could I share a sample plan for your team in {{city}} to review?",
									"I’ll close the loop for now. If you’d like to discuss {{offer}}, just reply here.",
								]
						)[i] +
						"\n\nBest,\n{{sender}}",
				},
			]),
		),
	);
}
export function merge(text, l, p) {
	const tags = {
		company: l.company,
		first_name: l.contact || l.company + " team",
		city: l.city || "your area",
		sender: p.company,
		target: l.target,
		offer: p.offer,
	};
	return text.replaceAll(/{{(\w+)}}/g, (match, k) => (Object.hasOwn(tags, k) ? tags[k] : match));
}
export function experiment(events) {
	const variants = ["A", "B"].map((v) => {
		const first = events.filter((e) => e.variant === v && e.step === 1);
		const sent = first.filter((e) => e.kind === "Sent").length;
		const opened = first.filter((e) => e.kind === "Opened").length;
		return { v, sent, opened, rate: opened / (sent || 1) };
	});
	const [a, b] = variants;
	return {
		variants,
		winner:
			a.sent >= 20 && b.sent >= 20 && Math.abs(a.rate - b.rate) >= 0.05
				? a.rate > b.rate
					? "A"
					: "B"
				: null,
	};
}

export const counts = (ev, kind) => ev.filter((e) => e.kind === kind).length;
