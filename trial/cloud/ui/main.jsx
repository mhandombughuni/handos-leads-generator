import { Agents } from "./agents";
import { Cable } from "lucide-react";
import { redraft } from "./redraft";
import { Planner, Recommendations, Controls } from "./assistant";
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
import { StatusBadge } from "./pilot-ui";
import { Sparkles, LocateFixed, Building2, Landmark } from "lucide-react";
import { counts, steps, experiment, stops, merge } from "../shared";
const tabs = [
	"Prospecting",
	"Saved leads",
	"Campaigns",
	"Sequences",
	"Analytics",
	"Company profile",
	"Connected Agents",
];
const icons = [Search, FolderHeart, Layers3, Mail, ChartNoAxesCombined, Settings, Cable];
const defaultFilter = {
	target: "",
	state: "",
	city: "",
	zip: "",
	exclude: "",
	source: "directory",
};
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
function MapView({ results, choose, inspect }) {
	const inspector = useRef(inspect);
	effect(() => {
		inspector.current = inspect;
	}, [inspect]);
	const pointsKey = JSON.stringify(results.map((l) => [l.id, l.lat, l.lng, l.company]));
	const box = useRef(),
		map = useRef(),
		markers = useRef(),
		callback = useRef();
	effect(() => {
		callback.current = choose;
	}, [choose]);
	const [fit, refit] = state(0);
	const plotted = results.filter((l) => Number.isFinite(l.lat) && Number.isFinite(l.lng)).length;
	const [note, set] = state("Open a pin for lead details. Click elsewhere to set a search area.");
	effect(() => {
		const m = (map.current = L.map(box.current, {
			scrollWheelZoom: false,
			zoomAnimation: false,
			fadeAnimation: false,
			markerZoomAnimation: false,
			minZoom: 2,
			zoomSnap: 0.25,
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
		let previousWidth = box.current.clientWidth;
		const observer = new ResizeObserver(() => {
			if (box.current?.isConnected) {
				m.invalidateSize({ animate: false });
				if (previousWidth !== box.current.clientWidth) {
					previousWidth = box.current.clientWidth;
					refit((n) => n + 1);
				}
			}
		});
		observer.observe(box.current);
		return () => {
			observer.disconnect();
			m.stop();
			m.remove();
		};
	}, []);
	effect(() => {
		const group = markers.current;
		group.clearLayers();
		const points = new Map();
		for (const [id, lat, lng, company] of JSON.parse(pointsKey)) {
			const l = { id, lat, lng, company };
			if (!Number.isFinite(l.lat) || !Number.isFinite(l.lng)) {
				continue;
			}
			points.set(l.id, l);
		}
		for (const l of points.values()) {
			const tip = document.createElement("span");
			tip.textContent = l.company;
			L.circleMarker([l.lat, l.lng], {
				bubblingMouseEvents: false,
				color: "#fff",
				weight: 2,
				radius: 8,
				fillColor: "#4a2eef",
				fillOpacity: 0.95,
			})
				.bindTooltip(tip)
				.on("click", () => {
					inspector.current(l);
				})
				.addTo(group);
		}
		if (points.size) {
			map.current.fitBounds(
				[...points.values()].map((l) => [l.lat, l.lng]),
				{ animate: false, maxZoom: 11, padding: [35, 35] },
			);
		} else {
			map.current.fitBounds(
				[
					[24.5, -125],
					[49.5, -66.5],
				],
				{ animate: false, padding: [8, 8] },
			);
		}
	}, [pointsKey, fit]);
	return (
		<section className="map">
			<div className="mapbar">
				<h2>
					<MapPin />
					Prospect map
				</h2>
				<span>
					{results.length ? plotted + " of " + results.length + " mapped" : "United States"}
				</span>
				<button type="button" onClick={() => refit((n) => n + 1)}>
					<LocateFixed />
					{plotted ? "Fit results" : "Recenter"}
				</button>
			</div>
			<div ref={box} className="canvas" aria-label="Interactive US prospect map" />
			<div className="mapfoot">
				<MapPin />
				{note}
				<a href="https://www.geonames.org/">GeoNames</a>
			</div>
		</section>
	);
}
function ResponseTrend({ events }) {
	const series = ["Opened", "Replied", "Booked"];
	const totals = series.map(() => new Set());
	const daily = new Map();
	for (const event of [...events].sort((a, b) => a.at - b.at)) {
		const index = series.indexOf(event.kind);
		if (index >= 0) {
			totals[index].add(event.id);
		}
		daily.set(
			day(event.at),
			totals.map((set) => set.size),
		);
	}
	const values = [...daily.values()];
	const peak = Math.max(1, ...values.flat());
	return (
		<figure className="trend">
			<figcaption>Cumulative responses · unique leads by activity date</figcaption>
			<div className="trendKeys">
				{series.map((name, i) => (
					<span key={name}>
						<i />
						{name} <b>{totals[i].size}</b>
					</span>
				))}
			</div>
			{values.length > 1 && (
				<>
					<svg
						viewBox="0 0 700 140"
						preserveAspectRatio="none"
						role="img"
						aria-label="Cumulative simulated responses across selected dates"
					>
						{[10, 50, 90, 130].map((y) => (
							<line key={y} x1={0} x2={700} y1={y} y2={y} stroke="#ced8ed" />
						))}
						{series.map((name, i) => (
							<polyline
								key={name}
								fill="none"
								vectorEffect="non-scaling-stroke"
								strokeWidth={3}
								points={values
									.map((v, j) =>
										[(j * 700) / (values.length - 1), 130 - (120 * v[i]) / peak].join(","),
									)
									.join(" ")}
							/>
						))}
					</svg>
					<div className="line">
						<span>{[...daily.keys()][0]}</span>
						<span>{[...daily.keys()].at(-1)}</span>
					</div>
				</>
			)}
		</figure>
	);
}
function Stats({ items }) {
	return (
		<div className={items.length > 4 ? "stats metrics" : "stats"}>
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
function Dialog({ drawer, title, close, children }) {
	const ref = useRef();
	effect(() => {
		ref.current.showModal();
	}, []);
	return (
		<dialog
			aria-label={title}
			className={drawer ? "pilot-drawer drawer" : ""}
			ref={ref}
			onCancel={close}
		>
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

function App() {
	const [proposal, propose] = state(null),
		[answer, assess] = state(null),
		[goal, setGoal] = state(""),
		[suggestion, suggest] = state(null);
	function noteUsage(data) {
		if (data?.usage) {
			workspace((old) => ({ ...old, usage: data.usage }));
		}
	}
	function plan(brief) {
		job(async () => {
			const data = await api("plan", { brief, objective: goal });
			if (!data) {
				return;
			}
			noteUsage(data);
			propose(data);
		});
	}
	function applyCriteria(patch) {
		const plan = proposal?.plan;
		const { target, state, city, zip, source } = { ...plan, ...patch };
		query({ ...defaultFilter, exclude: q.exclude, target, state, city, zip, source });
		if (plan) {
			propose({ ...proposal, plan: { ...plan, target }, applied: true });
		}

		assess(null);
		list([]);
		pick([]);
		showBatch(null);
		find("");
		turn(0);
		minimum("");
	}
	function analyze() {
		job(async () => {
			const data = await api("assess", { objective: goal, ids: results.map((x) => x.id) });
			if (data) {
				noteUsage(data);
				assess(data);
			}
		});
	}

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
		[batch, showBatch] = state(null),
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
	async function search(params, index = 0, limit = 0) {
		assess(null);
		propose(null);
		const input = { ...defaultFilter, ...params };
		query(input);
		turn(0);
		pick([]);
		find("");
		minimum("");
		open("");
		list([]);
		showBatch(null);
		assess(null);
		const data = await api("search", { ...input, page: index });
		if (!data) {
			return;
		}
		const rows = data.leads.filter(
			(l) =>
				!input.exclude
					.toLowerCase()
					.split(",")
					.some((x) => x.trim() && l.company.toLowerCase().includes(x.trim())),
		);
		list(rows);
		noteUsage(data);
		showBatch({ index, input, more: data.more, summary: data.summary });
		if (limit && rows.length) {
			const ranked = await api("assess", { objective: goal, ids: rows.map((r) => r.id) });
			if (!ranked) {
				return;
			}
			noteUsage(ranked);
			const items = ranked.items.filter((x) => !w.dismissed.includes(x.id)).slice(0, limit);
			assess({ ...ranked, items });
			tell(
				"Shortlist · " +
					items.length +
					" ranked matches from " +
					rows.length +
					" results. All results remain below.",
			);
			requestAnimationFrame(() => document.getElementById("matches")?.scrollIntoView());
		}
	}
	async function init() {
		const data = await api("workspace");
		if (!data) {
			return;
		}
		workspace(data);
		if (data.agents && (location.hash.startsWith("#consent=") || location.hash === "#agents")) {
			go(6);
		}
		setGoal(data.profile.objective || "");
		query({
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
		suggest(null);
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
			<span>Prospecting Studio</span>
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
									Find businesses, review public records and practice outreach in your own
									workspace.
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
				[
					l.company,
					l.city,
					l.state,
					l.contact,
					l.target,
					l.address,
					l.source,
					l.phone,
					l.email,
					l.stage,
				]
					.join(" ")
					.toLowerCase()
					.includes(filter.toLowerCase()) &&
				(!min || Boolean(l[min])),
		)
		.sort((a, b) =>
			sort === "City" ? a.city.localeCompare(b.city) : a.company.localeCompare(b.company),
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
	function revealMap() {
		if (q.source === "registry") {
			applyCriteria({
				source: "directory",
				state: "",
				city: "",
				zip: "",
				target: p.targets.split(",")[0],
			});
		}

		requestAnimationFrame(() =>
			document.querySelector(".canvas")?.scrollIntoView({ block: "center" }),
		);
	}

	const table = (
		<section className="panel pilot-board">
			<div className="pilot-results-heading">
				<h2>
					{tab ? "Saved leads" : "Discovery board"} · {rows.length}
				</h2>
			</div>
			<div className="line">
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
					<option>City</option>
				</select>
				<select
					aria-label="Contact filter"
					value={min}
					onChange={(e) => {
						minimum(e.target.value);
						turn(0);
					}}
				>
					<option value="">All contacts</option>
					<option value="phone">Has phone</option>
					<option value="email">Has email</option>
				</select>
			</div>
			<div className={picked.length ? "line tools selection" : "line tools"}>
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
							[
								"Company",
								"City",
								"State",
								"Target",
								"Contact",
								"Email",
								"Phone",
								"Street",
								"ZIP",
								"Source",
								"Source record",
								"Attribution and terms",
								"Registration",
								"Filed",
								"Stage",
							],
							...rows.map((l) => [
								l.company,
								l.city,
								l.state,
								l.target,
								l.contact,
								l.email,
								l.phone,
								l.address,
								l.zip,
								l.source,
								l.url,
								l.source === "OpenStreetMap"
									? "© OpenStreetMap contributors · ODbL https://www.openstreetmap.org/copyright"
									: l.source === "Colorado SOS"
										? "Colorado SOS https://data.colorado.gov/terms"
										: l.source === "New York DOS"
											? "New York DOS https://data.ny.gov/dataset/OPEN-NY-Terms-Of-Use/77gx-ii52"
											: "",
								l.registration,
								l.filed,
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
							{["Business", "Location", "Contact details", "Stage", ""].map((t) => (
								<th key={t}>
									{t === "Contact details" && !tab && q.source === "registry"
										? "Registration / filed"
										: t}
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{visible.map((l) => (
							<tr key={l.id} data-selected={picked.includes(l.id)}>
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
										{l.category || l.target}{" "}
										<span className="pilot-source">{l.source || "Manual"}</span>
									</p>
								</td>
								<td>
									{l.nearby ? "Near " : ""}
									{[l.city, l.state].filter(Boolean).join(", ") || "Not listed"} {l.zip}
									<p>{l.address}</p>
								</td>
								<td>
									{l.phone || l.registration || l.email || "Not listed"}
									<p>{l.phone ? l.email : l.filed}</p>
								</td>
								<td>
									<StatusBadge stage={l.stage || "New"} />
								</td>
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
			{!rows.length && (
				<p>
					{busy
						? "Looking up businesses…"
						: !tab && !batch
							? "Choose a business category or registered name and search."
							: "No matches. Try a different keyword or clear the filters."}
				</p>
			)}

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
			{tabs.slice(0, w.agents ? 7 : 6).map((t, i) => {
				const Icon = icons[i];
				return (
					<button
						type="button"
						aria-current={tab === i ? "page" : undefined}
						className={tab === i ? "active" : ""}
						key={t}
						onClick={() => go(i)}
					>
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
			<main className="pilot-workspace" aria-busy={busy} data-screen={tab}>
				<div className="line pilot-page-heading">
					<div>
						<small>
							{p.company} / {p.industry}
						</small>
						<h1>
							{
								[
									"Discover prospects",
									"Saved leads",
									"Campaigns",
									"Outreach sequences",
									"Campaign analytics",
									"Company profile",
									"Connected Agents",
								][tab]
							}
						</h1>
						<p>
							{w.sources === "fixtures"
								? "Fictional local listings"
								: w.sources === "public"
									? "Public business data"
									: "Directory offline"}{" "}
							· Campaigns are simulated · No email is sent
						</p>
					</div>
					{tab === 0 ? (
						<div className="line">
							<button type="button" onClick={() => open("filters")}>
								<Bookmark /> Saved searches ({w.queries.length})
							</button>
						</div>
					) : tab === 1 ? (
						<button type="button" className="primary" onClick={() => open("manual")}>
							<Plus /> Add lead
						</button>
					) : tab === 2 || tab === 3 ? (
						actions
					) : null}
				</div>
				{tab !== 0 && (
					<button
						type="button"
						className="link"
						onClick={() => {
							go(0);
							propose(null);
							requestAnimationFrame(() => document.querySelector("#advisor input")?.focus());
						}}
					>
						Ask assistant
					</button>
				)}
				{!modal && alert}
				{notice && !modal && <p role="status">{notice}</p>}
				{busy && <div className="progress" role="status" aria-label="Processing request" />}
				{tab === 6 && w.agents && (
					<Agents
						{...{ api, job, w, workspace, go, camp, tell }}
						view={(data) => {
							go(0);
							const input = { ...defaultFilter, ...data.criteria };
							query(input);
							list(data.leads);
							showBatch({ index: 0, input, more: false, summary: data.summary || "Agent ranking" });
							assess(data.items ? { items: data.items, mode: data.mode } : null);
							propose(null);
						}}
					/>
				)}
				{tab === 0 && (
					<>
						{
							<Planner
								navigate={(i) => {
									go(i);
									if (i === 0) {
										revealMap();
									}
								}}
								leads={[
									...new Map(
										[...saved, ...results.map((l) => lookup(l.id))].map((l) => [l.id, l]),
									).values(),
								]}
								rewrite={(l, style) => {
									const m = member(l.id);
									const original = l.draft || merge(c.sequence[0][m?.variant || "A"].body, l, p);
									suggest({ draft: redraft(original, l, p, style), original });
									focus(l.id);
									open("lead");
								}}
								profile={p}
								busy={busy}
								run={plan}
								mode={w.assistantMode}
								proposal={proposal}
								hasResults={results.length > 0}
								analyze={() => {
									analyze();
									document.getElementById("matches")?.scrollIntoView();
								}}
								apply={applyCriteria}
								reset={() => propose(null)}
							/>
						}
						{q.source === "directory" && (
							<MapView
								results={rows}
								inspect={(l) => detail(lookup(l.id))}
								choose={(city, state) => update({ city, state, zip: "" })}
							/>
						)}
						<form
							onSubmit={(e) => {
								e.preventDefault();
								job(() => search(q, 0, proposal?.applied ? proposal.limit : 0));
							}}
						>
							<div className="sources" id="criteria">
								<button
									type="button"
									disabled={busy}
									aria-pressed={q.source !== "registry"}
									onClick={() => {
										propose(null);
										query({ ...q, source: "directory" });
										showBatch(null);
										assess(null);
										list([]);
										pick([]);
									}}
								>
									<Building2 /> Search Business Directory
								</button>
								<button
									type="button"
									disabled={busy}
									aria-pressed={q.source === "registry"}
									onClick={() => {
										propose(null);
										query({
											...q,
											source: "registry",
											state: ["NY", "CO"].includes(q.state) ? q.state : "CO",
											city: "",
											zip: "",
										});
										showBatch(null);
										assess(null);
										list([]);
										pick([]);
									}}
								>
									<Landmark /> Search by State Registration
								</button>
							</div>
							<p>
								{q.source === "registry"
									? "Search legal names in Colorado or New York. City and ZIP refer to filing addresses. More states coming soon."
									: q.zip || q.city
										? "Find nearby businesses around the city or ZIP center. Try restaurants or dentists. Use quotation marks to match a business name."
										: q.state
											? "Search a featured city in this state, or enter a city or ZIP to narrow your search."
											: "Nationwide preview · One featured city per state and DC, six markets at a time. Enter a city or ZIP for local results."}
							</p>
							<div className="filters">
								<label>
									{q.source === "registry"
										? "Registered name contains"
										: "Business category or name"}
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
										{q.source === "registry" ? (
											<>
												<option value="CO">Colorado</option>
												<option value="NY">New York</option>
											</>
										) : (
											<>
												<option value="">Nationwide</option>
												{chooseState}
											</>
										)}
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
										onChange={(e) =>
											update({
												zip: e.target.value,
												city: "",
												state: q.source === "registry" ? q.state : "",
											})
										}
									/>
								</label>
								<button type="submit" className="primary" disabled={busy}>
									<Search />{" "}
									{busy ? "Searching…" : proposal?.applied ? "Confirm & search" : "Search"}
								</button>
							</div>
							<div className="line">
								<details>
									<summary>More filters</summary>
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
						{batch && (
							<div className="line">
								<p>{batch.summary}</p>
								{batch.index > 0 && (
									<button
										type="button"
										onClick={() => job(() => search(batch.input, batch.index - 1))}
									>
										Previous markets
									</button>
								)}
								{batch.more && (
									<button
										type="button"
										onClick={() => job(() => search(batch.input, batch.index + 1))}
									>
										Next markets
									</button>
								)}
							</div>
						)}
						<Stats
							items={[
								["Matching businesses", results.length, Users],
								[
									"States represented",
									new Set(results.map((l) => l.state).filter(Boolean)).size,
									MapPin,
								],
								q.source === "registry"
									? [
											"Registration IDs",
											results.filter((l) => l.registration).length,
											ChartNoAxesCombined,
										]
									: ["With phone", results.filter((l) => l.phone).length, ChartNoAxesCombined],
								["Saved leads", saved.length, FolderHeart],
							]}
						/>
					</>
				)}
				{tab < 2 && table}
				{tab === 0 && results.length > 0 && (
					<Recommendations
						answer={answer}
						run={analyze}
						busy={busy}
						results={results}
						saved={saved}
						dismissed={w.dismissed}
						dismiss={(id, undo) => change("dismiss", { id, undo }, undo ? "Restored" : "Dismissed")}
						save={(id) => bulk([id])}
						draft={(l, item) => {
							focus(l.id);
							suggest(item);
							open("lead");
						}}
						view={detail}
						refine={() => {
							propose(null);
							assess(null);
						}}
					/>
				)}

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
							<h2>Enrolled leads · {c.members.length}</h2>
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
										Variant {m.variant} · {m.sent}/3 sent{" "}
										<progress aria-label="Sequence progress" value={m.sent} max="3" />
									</span>
									<StatusBadge
										stage={m.stopped || (m.sent === 3 ? "Complete" : "Due " + date(m.due))}
									/>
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
							{!!selected.length && <ResponseTrend events={selected} />}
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
								setGoal(data.objective);
								propose(null);
								pick([]);
								query({ ...defaultFilter, target: data.targets.split(",")[0].trim() });
								list([]);
								showBatch(null);
								assess(null);
							});
						}}
					>
						{profileFields(p)}
						<label>
							Preferred geography
							<input
								name="geography"
								maxLength={80}
								defaultValue={p.geography}
								placeholder="Denver, CO"
							/>
						</label>
						<label>
							Commercial objective
							<input
								name="objective"
								maxLength={140}
								defaultValue={p.objective}
								placeholder="Book a pilot"
							/>
						</label>
						<button type="submit" className="primary">
							Save profile
						</button>
					</form>
				)}
				{tab === 5 && <Controls usage={w.usage} job={job} api={api} />}
				<footer>
					Prospecting Studio · Business listings ©{" "}
					<a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors (ODbL)</a> ·
					US city data from <a href="https://www.geonames.org/">GeoNames</a> ·{" "}
					<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
				</footer>
			</main>
			{modal && (
				<Dialog
					drawer={modal === "lead"}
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
										{f.zip || [f.city, f.state].filter(Boolean).join(", ") || "Nationwide"}{" "}
										{f.source === "registry" ? " · Registrations" : " · Directory"}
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
								contact: "Contact name (optional)",
								email: "Email (optional)",
								phone: "Phone (optional)",
								target: "Industry",
								city: "City",
							}).map(([k, v]) => (
								<label key={k}>
									{v}
									<input
										name={k}
										type={k === "email" ? "email" : "text"}
										required={k !== "email" && k !== "contact" && k !== "phone"}
									/>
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
							fit={answer?.items.find((item) => item.id === lead.id)}
							l={lead}
							suggestion={suggestion}
							{...{ p, c, events, change, bulk, selectCampaign, busy }}
							m={member(lead.id)}
						/>
					)}
				</Dialog>
			)}
		</>
	);
}
function Details({ fit, suggestion, l, p, c, m, events, change, bulk, selectCampaign, busy }) {
	const first = c.sequence[0][m?.variant || "A"];
	const editor = useRef(null);
	const [undo, restore] = state(suggestion?.original);

	const history = events.filter((e) => e.id === l.id);
	return (
		<>
			<p>
				{l.category || l.target} <span className="pilot-source">{l.source || "Manual"}</span>
			</p>
			<div className="pilot-evidence">
				<strong>
					{fit
						? fit.score + "/100 fit · " + fit.confidence + " evidence confidence"
						: "Fit not assessed"}
				</strong>
				{fit && (
					<>
						<p>{fit.reasons.join(" · ")}</p>
						<p>Unknown · {fit.unknown.join(", ")}</p>
						<p>{fit.next}</p>
					</>
				)}

				<StatusBadge stage={l.stage || "New"} />
				<p>
					{l.source} · {l.registration ? "Registration" : "Business listing"}
				</p>
			</div>
			<h3>Business details</h3>
			{[
				[
					l.registration ? "Filing location" : "Location",
					[l.address, [l.city, l.state].filter(Boolean).join(", "), l.zip]
						.filter(Boolean)
						.join(" "),
				],
				["Contact", l.contact],
				["Phone", l.phone],
				["Email", l.email],
				["Hours", l.hours],
				["Registration ID", l.registration],
				["Filed", l.filed],
			]

				.map(
					([k, v]) =>
						(v || ["Phone", "Email"].includes(k)) && (
							<div key={k} className="item">
								<b>{k}</b>
								{v || "Not listed"}
							</div>
						),
				)}
			{l.nearby && <p>City estimated from the search center.</p>}
			{l.url && (
				<a className="link" href={l.url} target="_blank" rel="noreferrer">
					View record on {l.source} ↗
				</a>
			)}
			<div className="line">
				<h3>Campaign</h3>
				{selectCampaign}
			</div>
			<p>
				{m
					? "Variant " + m.variant + " · " + m.sent + " of 3 sent"
					: "New enrollment · Automatic A/B assignment"}
			</p>
			{suggestion && (
				<p>
					{m?.sent
						? "The first step has already run. Choose an unsent campaign to review this draft."
						: l.draft
							? "Saving replaces the existing draft. Review before saving."
							: "Suggested draft · review before saving. No email will be sent."}
				</p>
			)}
			{!m?.sent && (
				<form
					key={c.id}
					onSubmit={(e) => change("update", { id: l.id, ...form(e) }, "Draft saved")}
				>
					<label>
						Personal first message · overrides the default for this lead
						<textarea
							ref={editor}
							name="draft"
							rows="6"
							maxLength={3000}
							defaultValue={suggestion?.draft || l.draft || merge(first.body, l, p)}
						/>
					</label>
					<div className="line">
						<small>Rewrite locally</small>
						{["Shorter", "Warmer", "Formal", "Direct", "Follow-up"].map((style) => (
							<button
								type="button"
								key={style}
								onClick={() => {
									const current = editor.current.value;
									restore(current);
									editor.current.value = redraft(current, l, p, style);
									editor.current.focus();
								}}
							>
								{style}
							</button>
						))}
						{undo !== undefined && (
							<button
								type="button"
								onClick={() => {
									editor.current.value = undo;
									restore(undefined);
								}}
							>
								Undo rewrite
							</button>
						)}
					</div>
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
	const [touch, selectTouch] = state(0);
	const [draft, set] = state(c.sequence),
		[variant, choose] = state("A"),
		[preview, show] = state(false);
	const current = draft[touch][variant];
	const fields = useRef({});
	const field = useRef("body");
	const [prior, undo] = state(null);
	function edit(key, value) {
		set(draft.map((x, i) => (i === touch ? { ...x, [variant]: { ...current, [key]: value } } : x)));
	}
	function insert(token) {
		const key = field.current;
		const input = fields.current[key];
		if (!input) {
			return;
		}
		const start = input.selectionStart;
		const next = current[key].slice(0, start) + token + current[key].slice(input.selectionEnd);
		if (next.length > input.maxLength) {
			return;
		}
		edit(key, next);
		requestAnimationFrame(() => {
			input.focus();
			input.setSelectionRange(start + token.length, start + token.length);
		});
	}
	const valid = draft.every((pair) =>
		Object.values(pair).every((t) => t.subject.trim() && t.body.trim() && t.body.length <= 2400),
	);
	return (
		<section className="panel pilot-sequence">
			<div className="line">
				<div>
					<h2>{c.title}</h2>
					<p>Three-touch sequence · Simulation only</p>
				</div>
				<button type="button" onClick={() => show(!preview)}>
					{preview ? "Edit" : "Preview"}
				</button>
				<button
					type="button"
					className="primary"
					disabled={busy || !valid}
					onClick={() =>
						change("sequence", { campaign: c.id, sequence: draft }, "Sequence saved", () =>
							undo(null),
						)
					}
				>
					Save sequence
				</button>
			</div>
			<div className="pilot-timeline">
				{steps.map((day, i) => (
					<button
						className="touch"
						key={day}
						aria-pressed={touch === i}
						type="button"
						onClick={() => {
							selectTouch(i);
							undo(null);
						}}
					>
						<small>Day {day}</small>
						<strong>{["Introduction", "Follow-up", "Close the loop"][i]}</strong>
					</button>
				))}
			</div>
			<div className="pilot-composer">
				<section className="pilot-editor">
					<div className="pilot-views">
						{["A", "B"].map((v) => (
							<button
								type="button"
								className="variant"
								key={v}
								aria-pressed={variant === v}
								onClick={() => {
									choose(v);
									undo(null);
								}}
							>
								Variant {v}
							</button>
						))}
					</div>
					{preview ? (
						<div className="pilot-preview">
							<small>
								{lead ? "Preview for " + lead.company : "Template preview · no lead selected"}
							</small>
							<h3 className="previewSubject">
								{lead ? merge(current.subject, lead, p) : current.subject}
							</h3>
							<pre className="previewBody">
								{lead ? merge(current.body, lead, p) : current.body}
							</pre>
						</div>
					) : (
						<>
							{["subject", "body"].map((key) => {
								const Input = key === "subject" ? "input" : "textarea";
								return (
									<label key={key}>
										{key === "subject" ? "Subject" : "Message"}
										<Input
											ref={(el) => {
												fields.current[key] = el;
											}}
											value={current[key]}
											rows={9}
											maxLength={key === "subject" ? 100 : 2400}
											onFocus={() => {
												field.current = key;
											}}
											onChange={(e) => edit(key, e.target.value)}
										/>
									</label>
								);
							})}
							<div className="pilot-token-row">
								{["first_name", "company", "target", "city", "offer", "sender"].map((k) => (
									<button
										type="button"
										className="token"
										key={k}
										onClick={() => insert("{{" + k + "}}")}
									>
										{"{{" + k + "}}"}
									</button>
								))}
							</div>
						</>
					)}
				</section>
				<aside className="pilot-draft-assistant">
					<h3>
						<Sparkles /> Writing assistant
					</h3>
					<p>Local rewrite tools · Edit the current variant and preview it before saving.</p>
					<div className="line">
						{["Shorter", "Warmer", "Formal", "Direct"].map((style) => (
							<button
								type="button"
								key={style}
								disabled={preview || !current.body.trim()}
								onClick={() => {
									undo(current.body);
									edit(
										"body",
										redraft(
											current.body,
											{ company: "{{company}}" },
											{ company: "{{sender}}", offer: "{{offer}}" },
											style,
										),
									);
								}}
							>
								{style}
							</button>
						))}
						{prior !== null && (
							<button
								type="button"
								disabled={preview}
								onClick={() => {
									edit("body", prior);
									undo(null);
								}}
							>
								Undo rewrite
							</button>
						)}
					</div>
					<details key={touch + variant}>
						<summary>Show saved template</summary>
						<pre>{c.sequence[touch][variant].body}</pre>
						<button
							type="button"
							onClick={() => {
								undo(current.body);
								show(false);
								edit("body", c.sequence[touch][variant].body);
							}}
						>
							Use template
						</button>
					</details>
				</aside>
			</div>
			{!valid && (
				<p role="alert">Every variant needs a subject and a message of up to 2,400 characters.</p>
			)}
			<p>
				Replies, bookings, bounces and opt-outs stop follow-ups across campaigns. Sent messages keep
				their original text.
			</p>
		</section>
	);
}
createRoot(document.getElementById("root")).render(<App />);
