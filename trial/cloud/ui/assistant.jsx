import { useState } from "react";
import { ProspectingAssistant } from "./pilot-ui";
import { Sparkles } from "lucide-react";

export function Planner({
	navigate,
	leads,
	rewrite,
	profile,
	busy,
	run,
	proposal,
	hasResults,
	analyze,
	apply,
	reset,
	mode,
}) {
	const [brief, setBrief] = useState("");
	const [expanded, expand] = useState(false);
	const action = proposal?.action;
	const named = action?.style
		? leads.filter((l) =>
				brief.toLowerCase().includes(l.company.toLowerCase().split(" (fictional)")[0]),
			)
		: [];
	const choices = named.length ? named : leads;

	return (
		<ProspectingAssistant
			profile={profile}
			prompt={brief}
			setPrompt={(value) => {
				setBrief(value);
				expand(false);
				reset();
			}}
			mode={proposal?.mode || mode}
			run={run}
			disabled={busy}
		>
			{action && (
				<div className="proposal" role="status">
					{action.style ? (
						<>
							<b>{action.style} rewrite · Choose a prospect</b>
							<p>
								{choices.length
									? "Review the draft before saving. Nothing will be sent."
									: "Run a search or add a saved lead first."}
							</p>
							<div className="line">
								{choices.slice(0, expanded ? choices.length : 5).map((l) => (
									<button key={l.id} type="button" onClick={() => rewrite(l, action.style)}>
										{l.company} · {l.city} {l.draft ? "· Saved draft" : ""}
									</button>
								))}
								{choices.length > 5 && !expanded && (
									<button onClick={() => expand(true)} type="button">
										Show more prospects
									</button>
								)}
								{!choices.length && (
									<button type="button" onClick={() => navigate(1)}>
										Open saved leads
									</button>
								)}
							</div>
						</>
					) : (
						(action.tour || [action]).map((item) => (
							<div className="line" key={item.tab}>
								<button type="button" onClick={() => navigate(item.tab)}>
									Open {item.title}
								</button>
								<span>{item.hint}</span>
							</div>
						))
					)}
				</div>
			)}
			{proposal?.advice && (
				<div className="proposal" role="status">
					<b>{proposal.advice.summary}</b>
					<ol>
						{proposal.advice.steps.map((step) => (
							<li key={step}>{step}</li>
						))}
					</ol>
					<div className="line">
						{hasResults && (
							<button type="button" disabled={busy} onClick={analyze}>
								Analyze current results
							</button>
						)}
						{proposal.advice.topic === "registry" ? (
							<a
								href="#criteria"
								onClick={() =>
									apply({ source: "registry", state: "", city: "", zip: "", target: "" })
								}
							>
								Set up a registration search
							</a>
						) : (
							<button
								type="button"
								disabled={busy}
								onClick={() => {
									const text =
										"Find " +
										profile.targets.split(",")[0].trim() +
										(profile.geography ? " in " + profile.geography : "");
									setBrief(text);
									run(text);
								}}
							>
								Plan a search for {profile.targets.split(",")[0]}
							</button>
						)}
						<a href="#criteria">Edit search filters ↓</a>
					</div>
				</div>
			)}
			{proposal?.plan && (
				<div
					className="proposal"
					aria-live="polite"
					role="region"
					aria-label="Suggested search criteria"
				>
					<div className="pilot-criteria">
						<div>
							<strong>
								{proposal.plan.target || "Choose a category"} ·{" "}
								{proposal.plan.zip ||
									[proposal.plan.city, proposal.plan.state].filter(Boolean).join(", ") ||
									"Nationwide"}
							</strong>
							<p>Ownership, intent and need remain unverified.</p>
						</div>
						<button
							type="button"
							disabled={busy || !proposal.plan.target}
							onClick={() => {
								const { target, state, city, zip, source } = proposal.plan;
								apply({ target, state, city, zip, source });
								document.getElementById("criteria")?.scrollIntoView();
							}}
						>
							Use these criteria
						</button>
					</div>
					<b>Review the search fields below</b>
					<p>{proposal.plan.strategy}</p>
					{proposal.limit ? (
						<p>
							After confirmation, I’ll rank up to {proposal.limit} matches for{" "}
							{proposal.plan.target} near{" "}
							{[proposal.plan.city, proposal.plan.state, proposal.plan.zip]
								.filter(Boolean)
								.join(", ") || "your selected markets"}
							. Review the full list below the recommendations.
						</p>
					) : null}
					<ol>
						<li>
							Check the filters and select <strong>Confirm &amp; search</strong>.
						</li>
						<li>
							{proposal.limit ? (
								"Compare the ranked evidence and save promising"
							) : (
								<>
									Choose <strong>Analyze matches</strong> to compare the evidence and save
									promising{" "}
								</>
							)}{" "}
							prospects.
						</li>
					</ol>
					{proposal.plan.questions.map((t) => (
						<p className="question" key={t}>
							{t}
						</p>
					))}
					<div className="line">
						<span>Try another segment</span>
						{proposal.plan.alternatives.map((x) => (
							<button type="button" key={x} onClick={() => apply({ target: x })}>
								{x}
							</button>
						))}
					</div>
					<p>Suggested market · {proposal.plan.location}</p>
					<a href="#criteria">Edit search criteria ↓</a>
				</div>
			)}
		</ProspectingAssistant>
	);
}

export function Recommendations({
	answer,
	run,
	busy,
	results,
	saved,
	dismissed,
	dismiss,
	save,
	draft,
	view,
	refine,
}) {
	const [compare, set] = useState([]);
	const [hidden, reveal] = useState(false);
	const [expanded, expand] = useState(false);
	const candidates = answer?.items || [];
	const available = candidates.filter((item) => dismissed.includes(item.id) === hidden);
	const show =
		compare.length >= 2
			? available.filter((x) => compare.includes(x.id))
			: expanded
				? available
				: available.slice(0, 6);
	return (
		<section className="panel advice" id="matches">
			<div className="line">
				<h2>Prospect recommendations</h2>
				{answer && <em>{answer.mode}</em>}
				<button type="button" disabled={busy} onClick={run}>
					<Sparkles /> {answer ? "Refresh recommendations" : "Analyze matches"}
				</button>
			</div>
			<p>
				Fit measures overlap with your criteria and available evidence. It does not predict a sale.
				Published details may be incomplete.
			</p>
			{answer && (
				<>
					<div className="line">
						<b>
							{compare.length >= 2 ? "Side by side" : "Top matches"} · {available.length}{" "}
							{hidden ? "dismissed" : "available"}
						</b>
						<button
							type="button"
							onClick={() => {
								reveal(!hidden);
								set([]);
							}}
						>
							{hidden ? "Show recommendations" : "Show dismissed"}
						</button>
						{!!compare.length && (
							<button type="button" onClick={() => set([])}>
								Clear comparison
							</button>
						)}
						{available.length > 6 && compare.length < 2 && (
							<button type="button" onClick={() => expand(!expanded)}>
								{expanded ? "Show top six" : "Show all matches"}
							</button>
						)}
						<a href="#advisor" onClick={refine}>
							Refine criteria
						</a>
					</div>
					{!show.length && (
						<p>No recommendations here. Change the search or restore a dismissed result.</p>
					)}
					<div className="matches">
						{show.map((item) => {
							const l = results.find((r) => r.id === item.id);
							if (!l) {
								return null;
							}
							const checked = compare.includes(l.id);
							return (
								<article key={l.id}>
									<div className="line">
										<strong>{item.score}/100 fit</strong>
										<em>{item.confidence} evidence confidence</em>
									</div>
									<button type="button" className="link" onClick={() => view(l)}>
										{l.company}
									</button>
									<small>Source facts</small>
									<p>
										{[
											l.category,
											l.nearby ? "Near " + l.city : l.city,
											l.inferredState ? l.state + " (estimated)" : l.state,
											l.registration,
										]
											.filter(Boolean)
											.join(" · ")}
									</p>
									{l.url ? (
										<a href={l.url} target="_blank" rel="noreferrer">
											{l.source} ↗
										</a>
									) : (
										<p>{l.source}</p>
									)}
									<small>Why this fit</small>
									{item.reasons.length ? (
										item.reasons.map((r) => <p key={r}>{r}</p>)
									) : (
										<p>Insufficient evidence of a match.</p>
									)}
									<small>Unknown</small>
									<p>{item.unknown.join(" · ")}</p>
									<small>Suggested angle · {item.goal}</small>
									<p>{item.angle}</p>
									<p>{item.next}</p>
									<div className="line">
										<button
											type="button"
											disabled={busy}
											onClick={() => {
												set([]);
												dismiss(l.id, hidden);
											}}
										>
											{hidden ? "Restore" : "Dismiss"}
										</button>
										{!hidden && (
											<button
												type="button"
												aria-pressed={checked}
												onClick={() =>
													set(checked ? compare.filter((id) => id !== l.id) : [...compare, l.id])
												}
											>
												{checked ? "Selected" : "Compare"}
											</button>
										)}
									</div>
									{!hidden && (
										<div className="line">
											<button
												type="button"
												disabled={busy || saved.some((x) => x.id === l.id)}
												onClick={() => save(l.id)}
											>
												{saved.some((x) => x.id === l.id) ? "Saved" : "Save lead"}
											</button>
											<button className="primary" type="button" onClick={() => draft(l, item)}>
												Review draft
											</button>
										</div>
									)}
								</article>
							);
						})}
					</div>
					{available.length > 6 && compare.length < 2 && (
						<p>
							Showing six recommendations. Dismiss results or refine the search to narrow your list.
						</p>
					)}
				</>
			)}
		</section>
	);
}
export function Controls({ usage, job, api }) {
	const [confirm, set] = useState(false);
	if (!usage) {
		return null;
	}
	return (
		<section className="panel">
			<h2>Usage & privacy</h2>
			<p>
				Daily usage · {usage.day} UTC · Reserved model budget ${" "}
				{(usage.totals.reduce((s, t) => s + t.cost, 0) / 1_000_000).toFixed(4)}
			</p>
			<div className="line">
				{["search", "source", "assistant", "ai", "enrichment"].map((k) => (
					<em key={k}>
						{k} · {usage.totals.find((t) => t.kind === k)?.count || 0} / {usage.limits[k]}
					</em>
				))}
			</div>
			<div className="line">
				<button
					type="button"
					onClick={() =>
						job(async () => {
							const data = await api("export");
							const a = document.createElement("a");
							a.href = URL.createObjectURL(
								new Blob([JSON.stringify(data)], { type: "application/json" }),
							);
							a.download = "workspace.json";
							a.click();
							setTimeout(() => URL.revokeObjectURL(a.href), 2000);
						})
					}
				>
					Export my data
				</button>
				<button type="button" onClick={() => set(!confirm)}>
					Clear unsaved results
				</button>
				<button
					type="button"
					onClick={() =>
						job(async () => {
							await api("revoke");
							location.reload();
						})
					}
				>
					Sign out all sessions
				</button>
			</div>
			{confirm && (
				<div className="line">
					<p>
						Delete unsaved results, dismissals and cached analyses? Saved leads and campaigns stay
						intact.
					</p>
					<button
						type="button"
						onClick={() =>
							job(async () => {
								await api("clear", { confirm: "CLEAR UNSAVED" });
								location.reload();
							})
						}
					>
						Confirm deletion
					</button>
				</div>
			)}
		</section>
	);
}
