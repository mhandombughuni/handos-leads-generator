import { useState } from "react";
import { Sparkles, ArrowRight } from "lucide-react";

export function Planner({ profile, busy, run, proposal, goal, setGoal, apply, reset, mode }) {
	const [brief, setBrief] = useState("");
	return (
		<section className="panel advisor" id="advisor">
			<div className="line">
				<h2>
					<Sparkles /> AI Prospecting Assistant
				</h2>
				<em>{proposal?.mode || mode}</em>
			</div>
			<p>
				Plan a search for {profile.company} · {profile.offer}. You’ll review the criteria before
				searching.
			</p>
			<form
				onSubmit={(e) => {
					e.preventDefault();
					run(brief);
				}}
				className="brief"
			>
				<label>
					Who do you want to reach?
					<input
						required
						minLength={4}
						maxLength={400}
						placeholder="Find hotels in Denver, CO"
						value={brief}
						onChange={(e) => {
							setBrief(e.target.value);
							reset();
						}}
					/>
				</label>
				<label>
					Commercial objective
					<input
						value={goal}
						maxLength={140}
						onChange={(e) => {
							setGoal(e.target.value);
							reset();
						}}
						placeholder="Arrange a pilot"
					/>
				</label>
				<button type="submit" disabled={busy} className="primary">
					Propose criteria <ArrowRight />
				</button>
			</form>
			{proposal && (
				<div className="proposal" aria-live="polite">
					<b>Review the search fields below</b>
					<p>{proposal.plan.strategy}</p>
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
		</section>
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
		<section className="panel advice">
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
