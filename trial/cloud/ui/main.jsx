import { createRoot } from "react-dom/client";
import { useState as state, useEffect as effect, useRef } from "react";
import {
	Search,
	FolderHeart,
	Layers3,
	Mail,
	ChartNoAxesCombined,
	Settings,
	LogOut,
	Plus,
	X,
	Bookmark,
	ArrowUpRight,
	MapPin,
	Download,
	Check,
	ChevronRight,
	Users,
	Send,
	MousePointerClick,
	MessageCircle,
	Calendar,
} from "lucide-react";
import L from "leaflet";
import cities from "../../../lib/us-map-cities.json";
import { nearestCity } from "../../../lib/map-location";
import { steps, experiment, stops, merge } from "../shared";
const tabs = [
	"Prospecting",
	"Saved leads",
	"Campaigns",
	"Sequences",
	"Analytics",
	"Company profile",
];
const icons = [Search, FolderHeart, Layers3, Mail, ChartNoAxesCombined, Settings];
const defaultFilter = { target: "", state: "", city: "", zip: "", exclude: "", size: "" };
const date = (n) =>
	new Date(n).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const day = (n) => new Date(n).toISOString().slice(0, 10);
const fields = {
	company: "Company name",
	industry: "Your industry",
	targets: "Target customers, separated by commas",
	offer: "Your service or offer",
};
function profileFields(p = {}) {
	return Object.entries(fields).map(([k, label], i) => (
		<label key={k}>
			{label}
			<input
				name={k}
				required
				minLength={2}
				maxLength={90}
				defaultValue={p[k]}
				placeholder={
					[
						"Cedar & Co.",
						"Construction",
						"Hotels, offices, retail stores",
						"Commercial renovations",
					][i]
				}
			/>
		</label>
	));
}
const form = (e) => {
	e.preventDefault();
	return Object.fromEntries(new FormData(e.currentTarget));
};
function csv(rows) {
	const content = rows
		.map((row) =>
			row
				.map(
					(v) =>
						'"' +
						String(v ?? "")
							.replace(/^\s*[=+@-]/, "'$&")
							.replaceAll('"', '""') +
						'"',
				)
				.join(","),
		)
		.join("\r\n");
	const a = document.createElement("a");
	a.href = URL.createObjectURL(new Blob([content], { type: "text/csv" }));
	a.download = "handos-demo.csv";
	a.click();
	setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function MapView({ results, choose }) {
	const box = useRef(),
		map = useRef(),
		markers = useRef(),
		callback = useRef();
	effect(() => {
		callback.current = choose;
	}, [choose]);
	const [note, set] = state(
		"Click near a city to select it, then search. Drag to explore or use + / − to zoom.",
	);
	effect(() => {
		const m = (map.current = L.map(box.current, {
			scrollWheelZoom: false,
			minZoom: 3,
			maxZoom: 16,
		}).setView([38, -97], 4));
		L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
			attribution:
				'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
		})
			.on("tileerror", () => set("Map tiles unavailable. Use city, state or ZIP below."))
			.addTo(m);
		markers.current = L.layerGroup().addTo(m);
		let pin;
		m.on("click", (e) => {
			const match = nearestCity(cities, e.latlng.lat, e.latlng.lng);
			if (!match) {
				set("Zoom closer to a US city or type a location below.");
				return;
			}
			pin?.remove();
			pin = L.circleMarker(match.city.slice(2), {
				color: "#152938",
				fillOpacity: 1,
				radius: 8,
			}).addTo(m);
			callback.current(match.city[0], match.city[1]);
			set(match.label + " selected. Search to update results.");
		});
		const observer = new ResizeObserver(() => m.invalidateSize());
		observer.observe(box.current);
		return () => {
			observer.disconnect();
			m.remove();
		};
	}, []);
	effect(() => {
		const group = markers.current;
		group.clearLayers();
		const points = new Map();
		for (const l of results) {
			if (!l.lat) {
				continue;
			}
			const key = l.city + ", " + l.state;
			const point = points.get(key) || { l, count: 0 };
			point.count++;
			points.set(key, point);
		}
		for (const [key, { l, count }] of points) {
			const tip = document.createElement("span");
			tip.textContent = key + " · " + count;
			L.circleMarker([l.lat, l.lng], {
				bubblingMouseEvents: false,
				color: "#fff",
				weight: 2,
				radius: count > 1 ? 10 : 6,
				fillColor: "#e85f23",
				fillOpacity: 0.95,
			})
				.bindTooltip(tip)
				.on("click", () => {
					callback.current(l.city, l.state);
					set(key + " selected. Search to narrow your results.");
				})
				.addTo(group);
		}
		if (points.size && points.size < 40) {
			map.current.fitBounds(
				[...points.values()].map(({ l }) => [l.lat, l.lng]),
				{ maxZoom: 11, padding: [35, 35] },
			);
		} else {
			map.current.setView([38, -97], map.current.getSize().x > 700 ? 4 : 3);
		}
	}, [results]);
	return (
		<section className="map">
			<div ref={box} className="canvas" aria-label="Interactive US prospect map" />
			<div className="mapfoot">
				<MapPin />
				{note}
				<a href="https://www.geonames.org/">GeoNames</a>
			</div>
		</section>
	);
}
function Stats({ items }) {
	return (
		<div className="stats">
			{items.map(([label, value, Icon]) => (
				<section key={label}>
					<span>
						<Icon />
						{label}
					</span>
					<strong>{value}</strong>
				</section>
			))}
		</div>
	);
}
function Dialog({ title, close, children }) {
	const ref = useRef();
	effect(() => {
		ref.current.showModal();
	}, []);
	return (
		<dialog ref={ref} onCancel={close}>
			<div className="line">
				<h2>{title}</h2>
				<button type="button" aria-label="Close" onClick={close}>
					<X />
				</button>
			</div>
			{children}
		</dialog>
	);
}
const counts = (ev, kind) => ev.filter((e) => e.kind === kind).length;
function App() {
	const [w, workspace] = state(),
		[busy, wait] = state(false),
		[error, fail] = state(""),
		[login, sign] = state(false),
		[tab, page] = state(0),
		[cid, camp] = state(""),
		[q, query] = state(defaultFilter),
		[results, list] = state([]),
		[picked, pick] = state([]),
		[modal, open] = state(""),
		[filter, find] = state(""),
		[num, turn] = state(0),
		[sort, order] = state("Company"),
		[notice, tell] = state(""),
		[active, focus] = state(""),
		[min, minimum] = state(""),
		[report, scope] = state(""),
		[from, start] = state(""),
		[to, end] = state("");
	const p = w?.profile,
		c = w?.campaigns.find((x) => x.id === cid) || w?.campaigns[0],
		saved = w?.saved || [],
		events = w?.events || [],
		today = w?.clock || 0;
	const lookup = (id) => saved.find((l) => l.id === id) || results.find((l) => l.id === id);
	const go = (i) => {
		page(i);
		pick([]);
		find("");
		turn(0);
		open("");
		tell("");
		fail("");
		minimum("");
		window.scrollTo(0, 0);
	};
	async function api(path, body = {}) {
		const r = await fetch("/" + path, {
			method: "POST",
			headers: { "Content-Type": "application/json", "X-Trial": "1" },
			body: JSON.stringify(body),
		});
		if (r.status === 401) {
			if (w) {
				location.reload();
				return;
			}
			workspace(null);
			return;
		}
		if (!r.headers.get("content-type")?.includes("application/json")) {
			throw Error("Workspace unavailable. Please refresh and try again.");
		}
		const data = await r.json();
		if (!r.ok) {
			throw Error(data.error);
		}
		return data;
	}
	function job(fn) {
		void execute(fn);
	}
	async function execute(fn) {
		if (busy) {
			return;
		}
		wait(true);
		fail("");
		tell("");
		try {
			await fn();
		} catch (error_) {
			fail(error_.message);
		} finally {
			wait(false);
		}
	}
	function change(path, body = {}, msg = "Saved", done = () => open("")) {
		return job(async () => {
			const data = await api(path, body);
			if (!data) {
				return;
			}
			workspace(data);
			done(data);
			tell(msg);
		});
	}
	async function search(params) {
		const data = await api("search", params);
		if (!data) {
			return;
		}
		list(
			data.filter(
				(l) =>
					(!params.size || l.size === params.size) &&
					!params.exclude
						.toLowerCase()
						.split(",")
						.some((x) => x.trim() && l.company.toLowerCase().includes(x.trim())),
			),
		);
		query(params);
		turn(0);
		pick([]);
		find("");
		minimum("");
		open("");
	}
	async function init() {
		const data = await api("workspace");
		if (!data) {
			return;
		}
		workspace(data);
		await search({
			...defaultFilter,
			target:
				data.profile.targets
					.split(",")
					.map((s) => s.trim())
					.find((s) => s.length > 1) || data.profile.targets,
		});
	}
	effect(() => {
		queueMicrotask(() => job(init));
	}, []);
	function detail(l) {
		focus(l.id);
		open("lead");
	}
	const alert = error ? <p role="alert">{error}</p> : null;
	const header = (
		<header>
			<img src="/logo.svg" width="36" height="36" alt="" />
			<div>
				<b>HANDOS</b>
				<small>TECHNOLOGIES</small>
			</div>
			<span>Lead prospector</span>
			<em>DEMO WORKSPACE</em>
			{p && (
				<>
					<b className="avatar">{p.company.slice(0, 2).toUpperCase()}</b>
					<button
						type="button"
						onClick={() =>
							job(async () => {
								await api("logout");
								location.reload();
							})
						}
					>
						<LogOut /> Sign out
					</button>
				</>
			)}
		</header>
	);
	if (!p) {
		return (
			<>
				{header}
				<main className="auth">
					{w === undefined && !error ? (
						"Loading workspace…"
					) : (
						<>
							<div>
								<small>HANDOS / PROSPECTING</small>
								<h1>Find your next customer.</h1>
								<p>
									Explore US markets, shortlist companies and test a campaign with fictional
									prospects.
								</p>
							</div>
							<form
								onSubmit={(e) => {
									const data = form(e);
									job(async () => {
										await api(login ? "login" : "signup", data);
										await init();
									});
								}}
							>
								<h2>{login ? "Welcome back" : "Create a workspace"}</h2>
								<label>
									Email
									<input name="email" type="email" required />
								</label>
								<label>
									Trial password
									<input
										type="password"
										name="password"
										required
										minLength={10}
										placeholder="At least 10 characters"
									/>
								</label>
								{!login && (
									<>
										<label>
											Invitation code
											<input name="code" required />
										</label>
										{profileFields()}
									</>
								)}
								{alert}
								<div className="line">
									<button type="submit" disabled={busy} className="primary">
										{login ? "Sign in" : "Create account"}
									</button>
									<button
										type="button"
										onClick={() => {
											sign(!login);
											fail("");
										}}
									>
										{login ? "Create account" : "Sign in instead"}
									</button>
								</div>
							</form>
						</>
					)}
				</main>
			</>
		);
	}
	const update = (patch) => query({ ...q, ...patch });
	const selectCampaign = (
		<select aria-label="Campaign" value={c.id} onChange={(e) => camp(e.target.value)}>
			{w.campaigns.map((a) => (
				<option key={a.id} value={a.id}>
					{a.title}
				</option>
			))}
		</select>
	);
	const member = (id) => c.members.find((m) => m.id === id);
	const all = tab === 0 ? results.map((l) => ({ ...l, ...lookup(l.id) })) : saved;
	const rows = all
		.filter(
			(l) =>
				[l.company, l.city, l.state, l.contact, l.target, l.stage]
					.join(" ")
					.toLowerCase()
					.includes(filter.toLowerCase()) &&
				(!min || l.audit.opportunity >= Number(min)),
		)
		.sort((a, b) =>
			sort === "Opportunity"
				? b.audit.opportunity - a.audit.opportunity
				: a.company.localeCompare(b.company),
		);
	const visible = rows.slice(num * 8, num * 8 + 8);
	const toggle = (id) =>
		pick(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
	const bulk = (ids, extra = {}) =>
		change(
			"bulk",
			{ ids, ...extra },
			extra.campaign
				? "Enrollment reviewed. Existing and stopped contacts are skipped."
				: extra.remove
					? "Removed from saved leads."
					: "Saved to your shortlist.",
			() => {
				pick([]);
				open("");
				if (extra.campaign) {
					go(2);
				}
			},
		);
	const table = (
		<section className="panel">
			<div className="line">
				<h2>
					{tab ? "Saved leads" : "Search results"} · {rows.length}
				</h2>
				<input
					type="search"
					aria-label="Filter leads"
					placeholder="Filter leads…"
					value={filter}
					onChange={(e) => {
						find(e.target.value);
						turn(0);
					}}
				/>
				<select aria-label="Sort results" value={sort} onChange={(e) => order(e.target.value)}>
					<option>Company</option>
					<option>Opportunity</option>
				</select>
				<select
					aria-label="Opportunity score"
					value={min}
					onChange={(e) => {
						minimum(e.target.value);
						turn(0);
					}}
				>
					<option value="">All scores</option>
					<option value="50">50+ opportunity</option>
					<option value="75">75+ opportunity</option>
				</select>
			</div>
			<div className="line tools">
				<button type="button" onClick={() => pick(rows.slice(0, 100).map((l) => l.id))}>
					Select all{rows.length > 100 ? " (100)" : ""}
				</button>
				<button type="button" disabled={!picked.length} onClick={() => pick([])}>
					Clear
				</button>
				<b>{picked.length} selected</b>
				{!tab && (
					<button type="button" disabled={!picked.length} onClick={() => bulk(picked)}>
						<Bookmark /> Save
					</button>
				)}
				{selectCampaign}
				<button
					type="button"
					className="primary"
					disabled={!picked.length}
					onClick={() => open("review")}
				>
					Review enrollment
				</button>
				<button
					type="button"
					disabled={!rows.length}
					onClick={() =>
						csv([
							["Company", "City", "State", "Target", "Contact", "Email", "Opportunity", "Stage"],
							...rows.map((l) => [
								l.company,
								l.city,
								l.state,
								l.target,
								l.contact,
								l.email,
								l.audit.opportunity,
								l.stage || "New",
							]),
						])
					}
				>
					<Download /> CSV
				</button>
			</div>
			<div className="scroll">
				<table>
					<thead>
						<tr>
							<th>
								<input
									type="checkbox"
									aria-label="Select page"
									checked={!!visible.length && visible.every((l) => picked.includes(l.id))}
									onChange={(e) =>
										pick(
											e.target.checked
												? [...new Set([...picked, ...visible.map((l) => l.id)])]
												: picked.filter((id) => !visible.some((l) => l.id === id)),
										)
									}
								/>
							</th>
							{["Business", "Location", "Opportunity", "Stage", ""].map((t) => (
								<th key={t}>{t}</th>
							))}
						</tr>
					</thead>
					<tbody>
						{visible.map((l) => (
							<tr key={l.id}>
								<td>
									<input
										type="checkbox"
										aria-label={l.company}
										checked={picked.includes(l.id)}
										onChange={() => toggle(l.id)}
									/>
								</td>
								<td>
									<button type="button" className="link" onClick={() => detail(l)}>
										{l.company} <ArrowUpRight />
									</button>
									<p>
										{l.target} · {l.size} employees
									</p>
								</td>
								<td>
									{l.city}, {l.state} {l.zip}
								</td>
								<td>
									<em>{l.audit.opportunity}/100</em>
									<p>{l.audit.classification}</p>
								</td>
								<td>{l.stage || "New"}</td>
								<td>
									<button type="button" onClick={() => (l.stage ? detail(l) : bulk([l.id]))}>
										{l.stage ? (
											<>
												<Check /> View
											</>
										) : (
											<>
												<Bookmark /> Save
											</>
										)}
									</button>
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
			{!rows.length && <p>No matches. Try a wider search or clear the filters.</p>}
			<div className="line">
				<span>
					{rows.length ? num * 8 + 1 : 0}–{num * 8 + visible.length} of {rows.length}
				</span>
				<button type="button" disabled={!num} onClick={() => turn(num - 1)}>
					Previous
				</button>
				<button type="button" disabled={(num + 1) * 8 >= rows.length} onClick={() => turn(num + 1)}>
					Next
				</button>
			</div>
		</section>
	);
	const lead = lookup(active);
	const nav = (
		<nav>
			<small>WORKSPACE</small>
			{tabs.map((t, i) => {
				const Icon = icons[i];
				return (
					<button type="button" className={tab === i ? "active" : ""} key={t} onClick={() => go(i)}>
						<Icon />
						{t}
					</button>
				);
			})}
			<div>
				<b>{p.company}</b>
				<p>{p.industry}</p>
			</div>
		</nav>
	);
	const chooseState = (
		<>
			{w.states.map((s) => (
				<option key={s}>{s}</option>
			))}
		</>
	);
	const pending = c.members.filter((m) => !m.stopped && m.sent < 3),
		due = pending.filter((m) => m.due <= today);
	const exp = experiment(events.filter((e) => e.campaign === c.id));
	const selected = events.filter(
		(e) =>
			(!report || e.campaign === report) &&
			(!from || day(e.at) >= from) &&
			(!to || day(e.at) <= to),
	);
	const actions = (
		<div className="line">
			{selectCampaign}
			<button type="button" onClick={() => open("create")}>
				<Plus /> Campaign
			</button>
		</div>
	);
	return (
		<>
			{header}
			{nav}
			<main aria-busy={busy}>
				<div className="line">
					<div>
						<small>
							{p.company} / {p.industry}
						</small>
						<h1>
							{
								[
									"Find your next opportunity",
									"Saved leads",
									"Campaigns",
									"Outreach sequences",
									"Campaign analytics",
									"Company profile",
								][tab]
							}
						</h1>
						<p>Fictional prospects and simulated activity · No email is sent</p>
					</div>
					{tab === 0 ? (
						<button type="button" onClick={() => open("filters")}>
							<Bookmark /> Saved searches ({w.queries.length})
						</button>
					) : tab === 1 ? (
						<button type="button" className="primary" onClick={() => open("manual")}>
							<Plus /> Add lead
						</button>
					) : tab === 2 || tab === 3 ? (
						actions
					) : null}
				</div>
				{!modal && alert}
				{notice && !modal && <p role="status">{notice}</p>}
				{busy && <div className="progress" />}
				{tab === 0 && (
					<>
						<MapView results={results} choose={(city, state) => update({ city, state, zip: "" })} />
						<form
							onSubmit={(e) => {
								e.preventDefault();
								job(() => search(q));
							}}
						>
							<div className="filters">
								<label>
									Target customer
									<input
										required
										minLength={2}
										maxLength={90}
										list="targets"
										value={q.target}
										onChange={(e) => update({ target: e.target.value })}
									/>
									<datalist id="targets">
										{p.targets.split(",").map((s, i) => (
											<option key={i} value={s.trim()} />
										))}
									</datalist>
								</label>
								<label>
									State
									<select
										value={q.state}
										onChange={(e) => update({ state: e.target.value, zip: "", city: "" })}
									>
										<option value="">Nationwide</option>
										{chooseState}
									</select>
								</label>
								<label>
									City
									<input
										value={q.city}
										placeholder="Any city"
										onChange={(e) => update({ city: e.target.value, zip: "" })}
									/>
								</label>
								<label>
									ZIP code
									<input
										inputMode="numeric"
										pattern="[0-9]{5}"
										maxLength={5}
										value={q.zip}
										placeholder="Optional"
										onChange={(e) => update({ zip: e.target.value, city: "", state: "" })}
									/>
								</label>
								<button type="submit" className="primary" disabled={busy}>
									<Search /> Search
								</button>
							</div>
							<div className="line">
								<details>
									<summary>More filters</summary>
									<label>
										Company size
										<select value={q.size} onChange={(e) => update({ size: e.target.value })}>
											<option value="">All sizes</option>
											{["1–10", "11–50", "51–200", "201+"].map((x) => (
												<option key={x}>{x}</option>
											))}
										</select>
									</label>
									<label>
										Exclude names
										<input
											placeholder="Comma-separated terms"
											value={q.exclude}
											onChange={(e) => update({ exclude: e.target.value })}
										/>
									</label>
								</details>
								<button
									type="button"
									onClick={() => change("filter", { query: q }, "Search saved")}
								>
									Save search
								</button>
							</div>
						</form>
						<Stats
							items={[
								["Matching leads", results.length, Users],
								["States & DC", new Set(results.map((l) => l.state)).size, MapPin],
								[
									"High opportunity",
									results.filter((l) => l.audit.opportunity >= 75).length,
									ChartNoAxesCombined,
								],
								["Saved leads", saved.length, FolderHeart],
							]}
						/>
					</>
				)}
				{tab < 2 && table}
				{tab === 2 && (
					<>
						<Stats
							items={[
								["Enrolled", c.members.length, Users],
								["Active", pending.length, Layers3],
								["Due now", due.length, Calendar],
								[
									"Sent",
									counts(
										events.filter((e) => e.campaign === c.id),
										"Sent",
									),
									Send,
								],
							]}
						/>
						<section className="panel">
							<div className="line">
								<div>
									<h2>Sequence status</h2>
									<p>Demo date · {date(today)} · Days 0, 3 and 7</p>
								</div>
								<button type="button" onClick={() => go(3)}>
									Edit sequence
								</button>
								<button
									type="button"
									disabled={!pending.length || !!due.length}
									onClick={() =>
										change(
											"run",
											{ campaign: c.id, advance: true },
											"Workspace clock advanced to the next step.",
										)
									}
								>
									Advance demo date
								</button>
								<button
									type="button"
									className="primary"
									disabled={!due.length || busy}
									onClick={() => change("run", { campaign: c.id }, "Due messages simulated.")}
								>
									Run due messages ({due.length})
								</button>
							</div>
							<h2>Enrolled leads</h2>
							{!c.members.length && (
								<button type="button" onClick={() => go(1)}>
									Choose saved leads <ChevronRight />
								</button>
							)}
							{c.members.map((m) => (
								<div className="item" key={m.id}>
									<button
										disabled={busy}
										type="button"
										className="link"
										onClick={() => detail(lookup(m.id))}
									>
										{lookup(m.id)?.company}
									</button>
									<span>
										Variant {m.variant} · {m.sent}/3 sent
									</span>
									<em>{m.stopped || (m.sent === 3 ? "Complete" : "Due " + date(m.due))}</em>
									<button disabled={busy} type="button" onClick={() => detail(lookup(m.id))}>
										View activity
									</button>
								</div>
							))}
						</section>
						<section className="panel">
							<h2>Automatic A/B experiment</h2>
							<p>
								{exp.winner
									? "80% of new enrollments favor " + exp.winner
									: "Even allocation until each variant has 20 first sends and open rates differ by at least 5 points."}
							</p>
							{exp.variants.map((x) => (
								<div key={x.v} className="item">
									<b>Variant {x.v}</b>
									{x.sent} first sends · {x.opened} opened{" "}
									<strong>{Math.round(100 * x.rate)}%</strong>
								</div>
							))}
						</section>
					</>
				)}
				{tab === 3 && (
					<Sequence
						key={c.id}
						{...{ c, p, change, busy }}
						lead={lookup(c.members[0]?.id) || saved[0] || results[0]}
					/>
				)}
				{tab === 4 && (
					<>
						<section className="panel">
							<div className="line">
								<label>
									Campaign
									<select value={report} onChange={(e) => scope(e.target.value)}>
										<option value="">All campaigns</option>
										{w.campaigns.map((x) => (
											<option key={x.id} value={x.id}>
												{x.title}
											</option>
										))}
									</select>
								</label>
								<label>
									From
									<input type="date" value={from} onChange={(e) => start(e.target.value)} />
								</label>
								<label>
									To
									<input type="date" value={to} onChange={(e) => end(e.target.value)} />
								</label>
								<button
									type="button"
									onClick={() => {
										scope("");
										start("");
										end("");
									}}
								>
									Reset
								</button>
								<button
									type="button"
									onClick={() =>
										csv([
											["Date", "Company", "Campaign", "Variant", "Step", "Event"],
											...selected.map((e) => [
												day(e.at),
												lookup(e.id)?.company,
												w.campaigns.find((x) => x.id === e.campaign)?.title,
												e.variant,
												e.step,
												e.kind,
											]),
										])
									}
								>
									<Download /> Export CSV
								</button>
							</div>
						</section>
						<Stats
							items={[
								"Sent",
								"Opened",
								"Clicked",
								"Replied",
								"Booked",
								"Bounced",
								"Unsubscribed",
							].map((kind, i) => [
								kind,
								counts(selected, kind),
								[Send, Mail, MousePointerClick, MessageCircle, Calendar, X, Users][i],
							])}
						/>
						<section className="panel">
							<h2>Outreach over time</h2>
							<p>Choose a day to inspect its activity.</p>
							{[...new Set(selected.map((e) => day(e.at)))].map((d) => {
								const n = selected.filter((e) => day(e.at) === d).length;
								return (
									<button
										type="button"
										className="bar"
										key={d}
										onClick={() => {
											start(d);
											end(d);
										}}
									>
										{d}
										<i style={{ width: (65 * n) / selected.length + "%" }} />
										{n} events
									</button>
								);
							})}
							{!selected.length && (
								<p>Run a campaign and simulate responses to see results here.</p>
							)}
						</section>
						<section className="panel">
							<h2>Campaign performance</h2>
							{w.campaigns
								.filter((x) => !report || x.id === report)
								.map((x) => {
									const ev = selected.filter((e) => e.campaign === x.id),
										sent = counts(ev, "Sent");
									return (
										<div className="item" key={x.id}>
											<button type="button" className="link" onClick={() => scope(x.id)}>
												{x.title}
											</button>
											{sent} sends · {counts(ev, "Opened")} opens · {counts(ev, "Replied")} replies
											· {counts(ev, "Booked")} bookings
										</div>
									);
								})}
						</section>
						<section className="panel">
							<h2>Activity history</h2>
							{selected.map((e, i) => (
								<div key={i} className="item">
									<button
										type="button"
										className="link"
										onClick={() => {
											camp(e.campaign);
											detail(lookup(e.id));
										}}
									>
										{lookup(e.id)?.company}
									</button>
									{date(e.at)} · Step {e.step}
									{e.variant}
									<em>{e.kind}</em>
								</div>
							))}
						</section>
					</>
				)}
				{tab === 5 && (
					<form
						onSubmit={(e) => {
							const data = form(e);
							change("profile", data, "Company updated", () => {
								query({ ...defaultFilter, target: data.targets.split(",")[0].trim() });
								list([]);
							});
						}}
					>
						{profileFields(p)}
						<button type="submit" className="primary">
							Save profile
						</button>
					</form>
				)}
				<footer>
					Handos Lead Engine · US city data from <a href="https://www.geonames.org/">GeoNames</a> ·{" "}
					<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
				</footer>
			</main>
			{modal && (
				<Dialog
					title={
						{
							lead: lead?.company,
							manual: "Add a lead",
							review: "Review enrollment",
							filters: "Saved searches",
							create: "New campaign",
						}[modal]
					}
					close={() => {
						open("");
						fail("");
					}}
				>
					{alert}
					{modal === "filters" && (
						<>
							{!w.queries.length && <p>Use Save search to keep a market here.</p>}
							{w.queries.map((f, i) => (
								<div className="item" key={i}>
									<button type="button" className="link" onClick={() => job(() => search(f))}>
										{f.target} ·{" "}
										{f.zip || [f.city, f.state].filter(Boolean).join(", ") || "Nationwide"} {f.size}
									</button>
									<button
										type="button"
										onClick={() => change("forget", { index: i }, "", () => {})}
									>
										Remove
									</button>
								</div>
							))}
						</>
					)}
					{modal === "manual" && (
						<form onSubmit={(e) => change("manual", form(e), "Lead added")}>
							{Object.entries({
								company: "Business",
								contact: "Contact name",
								email: "Email",
								target: "Industry",
								city: "City",
							}).map(([k, v]) => (
								<label key={k}>
									{v}
									<input name={k} type={k === "email" ? "email" : "text"} required />
								</label>
							))}
							<label>
								State<select name="state">{chooseState}</select>
							</label>
							<button type="submit" className="primary">
								Save lead
							</button>
						</form>
					)}
					{modal === "create" && (
						<form
							onSubmit={(e) =>
								change("create", form(e), "Campaign created", (data) => {
									camp(data.campaigns.at(-1).id);
									open("");
								})
							}
						>
							<label>
								Name
								<input name="title" required maxLength={100} />
							</label>
							<button type="submit" className="primary">
								Create campaign
							</button>
						</form>
					)}
					{modal === "review" && (
						<>
							<p>
								{c.title} · {picked.length} selected · No messages will be sent.
							</p>
							{picked.map((id) => (
								<div className="item" key={id}>
									{lookup(id)?.company}
									<em>{member(id) || stops.includes(lookup(id)?.stage) ? "Skipped" : "Ready"}</em>
								</div>
							))}
							<button
								type="button"
								disabled={busy}
								className="primary"
								onClick={() => bulk(picked, { campaign: c.id })}
							>
								Enroll eligible leads
							</button>
						</>
					)}
					{modal === "lead" && (
						<Details
							l={lead}
							{...{ p, c, events, change, bulk, selectCampaign, busy }}
							m={member(lead.id)}
						/>
					)}
				</Dialog>
			)}
		</>
	);
}
function Details({ l, p, c, m, events, change, bulk, selectCampaign, busy }) {
	const a = l.audit;
	const first = c.sequence[0][m?.variant || "A"];
	const history = events.filter((e) => e.id === l.id);
	return (
		<>
			<p>
				{l.city}, {l.state} · {l.target} · {l.size} employees
			</p>
			<div className="item">
				<b>
					{l.contact} · {l.role}
				</b>
				{l.email}
			</div>
			<h3>Digital opportunity audit · simulated</h3>
			<div className="stats">
				{["opportunity", "presence", "conversion", "workflow"].map((k) => (
					<section key={k}>
						{k}
						<strong>{a[k]}/100</strong>
					</section>
				))}
			</div>
			<ul>
				{a.findings.map((x) => (
					<li key={x}>{x}</li>
				))}
			</ul>
			<div className="line">
				<h3>Campaign</h3>
				{selectCampaign}
			</div>
			<p>
				{m
					? "Variant " + m.variant + " · " + m.sent + " of 3 sent"
					: "New enrollment · Automatic A/B assignment"}
			</p>
			{!m?.sent && (
				<form
					key={c.id}
					onSubmit={(e) => change("update", { id: l.id, ...form(e) }, "Draft saved")}
				>
					<label>
						Personal first message · overrides the default for this lead
						<textarea
							name="draft"
							rows="6"
							maxLength={3000}
							defaultValue={l.draft || merge(first.body, l, p)}
						/>
					</label>
					<button type="submit">Save draft &amp; lead</button>
				</form>
			)}
			<div className="line">
				{!l.stage && (
					<button type="button" onClick={() => bulk([l.id])}>
						Save lead
					</button>
				)}
				{!m && !stops.includes(l.stage) && (
					<button
						type="button"
						className="primary"
						onClick={() => bulk([l.id], { campaign: c.id })}
					>
						Enroll in campaign
					</button>
				)}
				{l.stage === "Saved" && !m && (
					<button type="button" onClick={() => bulk([l.id], { remove: true })}>
						Remove lead
					</button>
				)}
			</div>
			{!!m?.sent && (!m.stopped || m.stopped === "Replied") && (
				<>
					<h3>Simulate a response</h3>
					<div className="line">
						{(m.stopped ? ["Booked"] : ["Opened", "Clicked", ...stops]).map((kind) => (
							<button
								type="button"
								disabled={
									busy ||
									history.some((e) => e.step === m.sent && e.campaign === c.id && e.kind === kind)
								}
								key={kind}
								onClick={() => change("event", { id: l.id, campaign: c.id, kind }, kind, () => {})}
							>
								{kind}
							</button>
						))}
					</div>
				</>
			)}
			<h3>Activity timeline</h3>
			{!history.length && <p>No messages yet. Run due messages in Campaigns.</p>}
			{history.map((e, i) => (
				<div key={i} className="history">
					<b>
						{date(e.at)} · {e.kind} · {e.step}
						{e.variant}
					</b>
					{e.body && (
						<details>
							<summary>{e.subject}</summary>
							<pre>{e.body}</pre>
						</details>
					)}
				</div>
			))}
		</>
	);
}
function Sequence({ c, p, change, lead, busy }) {
	const [draft, set] = state(c.sequence),
		[variant, choose] = state("A"),
		[preview, show] = state(false);
	const sample = lead || {
		company: "Sample business",
		target: p.targets,
		contact: "Avery",
		city: "Denver",
	};
	return (
		<>
			<section className="panel">
				<div className="line">
					<h2>{c.title}</h2>
					{["A", "B"].map((v) => (
						<button
							type="button"
							className={variant === v ? "active" : ""}
							onClick={() => choose(v)}
							key={v}
						>
							Variant {v}
						</button>
					))}
					<button type="button" onClick={() => show(!preview)}>
						{preview ? "Edit" : "Preview"}
					</button>
					<button
						type="button"
						disabled={busy}
						className="primary"
						onClick={() =>
							change("sequence", { campaign: c.id, sequence: draft }, "Sequence saved")
						}
					>
						Save sequence
					</button>
				</div>
				<p>
					Personalization · {"{{first_name}} {{company}} {{target}} {{city}} {{offer}} {{sender}}"}
				</p>
			</section>
			{draft.map((pair, i) => (
				<section className="panel" key={i}>
					<h2>
						Day {steps[i]} · {["Introduction", "Follow-up", "Close the loop"][i]}
					</h2>
					{["subject", "body"].map((key) => {
						const Input = key === "subject" ? "input" : "textarea",
							value = pair[variant][key];
						return preview ? (
							<pre key={key}>{merge(value, sample, p)}</pre>
						) : (
							<label key={key}>
								{key}
								<Input
									value={value}
									rows={6}
									maxLength={key === "subject" ? 100 : 2400}
									onChange={(e) =>
										set(
											draft.map((x, j) =>
												j === i ? { ...x, [variant]: { ...x[variant], [key]: e.target.value } } : x,
											),
										)
									}
								/>
							</label>
						);
					})}
				</section>
			))}
			<p>
				Replies, bookings, bounces and opt-outs stop follow-ups across campaigns. Sent messages keep
				their original text.
			</p>
		</>
	);
}
createRoot(document.getElementById("root")).render(<App />);
