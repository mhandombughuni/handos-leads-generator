import { useEffect, useRef, useState } from "react";
import { Cable, ShieldCheck, RefreshCw } from "lucide-react";
import { steps } from "../shared";
const labels = {
	profile: "Read targets, industry, offer and goals for ranking",
	search: "Find and rank fictional prospects",
	save: "Propose saving leads",
	draft: "Prepare drafts and sequences with your company name",
	analytics: "Read simulated campaign counts",
};
const time = (n) => (n ? new Date(n).toLocaleString() : "No calls yet");
export function Agents({ api, job, w, workspace, view, go, camp, tell }) {
	const [data, set] = useState(null),
		[error, fail] = useState(""),
		[selected, select] = useState([]);
	const nonce = location.hash.match(/^#consent=(.+)$/)?.[1];
	const request = (op, id, extra) => api("agents", { op, id, ...extra });
	function refresh() {
		fail("");
		request(nonce ? "consent" : "list", nonce)
			.then((value) => {
				set(value);
				select(value.permissions || []);
			})
			.catch((error_) => fail(error_.message));
	}
	const initial = useRef(refresh);
	useEffect(() => {
		queueMicrotask(initial.current);
	}, []);
	const change = (op, id) =>
		job(async () => {
			set(await request(op, id));
			workspace(await api("workspace"));
			tell(
				{
					approve: "Approved and saved in this workspace.",
					reject: "Proposal rejected.",
					disconnect: "Access revoked.",
				}[op],
			);
		});
	const decide = (allow) =>
		job(async () => {
			const result = await request("decide", nonce, { allow, permissions: selected });
			location.replace(result.redirect);
		});
	if (error) {
		return (
			<div role="alert">
				{error}{" "}
				<button type="button" onClick={refresh}>
					Retry
				</button>
			</div>
		);
	}
	if (!data) {
		return <p role="status">Loading agent permissions…</p>;
	}
	if (nonce) {
		return (
			<section className="panel agents">
				<ShieldCheck />
				<h2>
					Allow {data.name} to access {w.profile.company}?
				</h2>
				<p>
					Unverified local client. Only continue if you started this connection. The authorization
					code will return to <strong>{data.redirect}</strong>.
				</p>
				{data.permissions.map((s) => (
					<label key={s}>
						<input
							type="checkbox"
							checked={selected.includes(s)}
							onChange={(e) =>
								select(e.target.checked ? [...selected, s] : selected.filter((x) => x !== s))
							}
						/>
						{labels[s]}
					</label>
				))}
				<p>
					Access lasts up to one hour. Saving requires your separate approval. No email is sent.
				</p>
				<div className="line">
					<button type="button" onClick={() => decide(false)}>
						Deny
					</button>
					<button
						type="button"
						className="primary"
						disabled={!selected.length}
						onClick={() => decide(true)}
					>
						Allow access
					</button>
				</div>
			</section>
		);
	}
	const queue = data.events.filter((e) => e.preview);
	return (
		<div className="agents">
			<section className="panel agent-connect">
				<div>
					<Cable />
					<h2>Connect an Agent</h2>
					<code>{location.origin}/mcp</code>
					<p>
						Use Streamable HTTP in a local OAuth client. Register http://127.0.0.1:PORT/callback,
						request only the permissions you need and approve in Studio. Agent searches use
						fictional listings. Approved actions save to this workspace.
					</p>
					<details>
						<summary>Try the local example</summary>
						<p>
							From the trial/cloud folder run{" "}
							<code>{w.sources === "public" ? "HANDOS_DEMO=1 " : ""}node connect-agent.mjs</code>.
							Open the printed URL and allow profile, search and save. Refresh activity to review
							the top three matches in Fairfax, VA.
						</p>
					</details>
				</div>
				<button type="button" onClick={refresh}>
					<RefreshCw size={16} /> Refresh activity
				</button>
			</section>
			<section className="panel">
				<h2>Usage · today UTC</h2>
				<div className="agent-usage">
					{["agent", "search", "assistant"].map((kind) => {
						const n = data.usage.totals.find((t) => t.kind === kind)?.count || 0,
							max = data.usage.limits[kind];
						return (
							<div key={kind}>
								<strong>
									{kind} · {n} / {max}
								</strong>
								<progress aria-label={kind} value={n} max={max || 1} />
							</div>
						);
					})}
				</div>
			</section>
			<section className="panel">
				<h2>Approval Queue · {queue.length}</h2>
				{!queue.length && <p>No proposals waiting for review.</p>}
				{queue.map(({ preview: v, name, id, tool }) => (
					<article key={id}>
						<h3>
							{v.title || tool.replaceAll("_", " ")} · {name}
						</h3>
						<p>
							Save {v.leads.length} prospects
							{v.sequence
								? " and queue eligible leads in a new simulated campaign. Run separately in Campaigns. Existing lead drafts override the first message"
								: v.drafts
									? " with drafts"
									: ""}
							. No delivery.
						</p>
						{v.items.map((item) => (
							<div key={item.id}>
								<strong>
									{v.leads.find((l) => l.id === item.id).company} · {item.score}
								</strong>
								<p>
									{item.reasons.join(" · ")} · {item.angle}
								</p>
								<pre>{v.drafts?.find((d) => d.id === item.id)?.draft}</pre>
							</div>
						))}
						{v.sequence?.map((step, i) => (
							<details key={steps[i]}>
								<summary>Day {steps[i]} · Review both variants</summary>
								{Object.entries(step).map(([k, t]) => (
									<pre key={k}>
										{k} · {t.subject}
										{"\n"}
										{t.body}
									</pre>
								))}
							</details>
						))}
						<div className="line">
							<button type="button" className="primary" onClick={() => change("approve", id)}>
								Approve
							</button>
							<button type="button" onClick={() => change("reject", id)}>
								Reject
							</button>
						</div>
					</article>
				))}
			</section>
			<section className="panel">
				<h2>Connected Agents</h2>
				{!data.grants.length && <p>No connections yet.</p>}
				{data.grants.map((g) => {
					const status = g.revoked ? "Disconnected" : g.until <= data.now ? "Expired" : "Connected";
					return (
						<article className="agent-row" key={g.id}>
							<div>
								<strong>
									{g.name} · {status}
								</strong>
								<p>
									{g.permissions} · {g.calls}/{data.cap} calls today
								</p>
								<small>Last activity · {time(g.last)}</small>
							</div>
							{status === "Connected" && (
								<button type="button" onClick={() => change("disconnect", g.id)}>
									Revoke
								</button>
							)}
						</article>
					);
				})}
			</section>
			<section className="panel">
				<h2>Agent Activity · 24 hours</h2>
				{!data.events.length && <p>Searches, reviews and failures will appear here.</p>}
				{data.events.map((e) => (
					<article key={e.id} className="agent-row">
						<div>
							<strong>
								{e.tool.replaceAll("_", " ")} · {e.status}
							</strong>
							<p>
								{e.name} · {time(e.at)}
							</p>
						</div>
						{e.status === "found" && (
							<button
								type="button"
								onClick={() => job(async () => view(await request("result", e.id)))}
							>
								View {e.count} leads
							</button>
						)}
						{e.status === "approved" && (
							<button
								type="button"
								onClick={() => {
									if (e.campaign) {
										camp(e.campaign);
										go(2);
									} else {
										go(1);
									}
								}}
							>
								{e.campaign ? "Open campaign" : "Open saved leads"}
							</button>
						)}
						{e.status === "read" && e.count > 0 && (
							<button
								type="button"
								onClick={() => job(async () => view(await request("result", e.id)))}
							>
								View ranking
							</button>
						)}
					</article>
				))}
			</section>
		</div>
	);
}
