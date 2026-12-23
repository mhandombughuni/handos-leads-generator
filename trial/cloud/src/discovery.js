import cities from "../../../lib/us-map-cities.json";
import metros from "./metros.json";
import zipTable from "../generated/zips.txt?raw";

const groups = [
	[
		/^(corporate|corporations?|business(es)?|offices?|companies|corporate offices?)$/,
		"office",
		".",
	],
	[/restaurants?|dining|food service/, "amenity", "restaurant|fast_food|food_court"],
	[/coffee|caf[eé]/, "amenity", "cafe"],
	[/dent(al|ist)/, "amenity|healthcare", "dentist"],
	[/hospital(?!ity)/, "amenity|healthcare", "hospital"],
	[
		/health|clinic|medical|doctor|physician/,
		"healthcare|amenity",
		"hospital|clinic|doctors|physiotherapist|dentist|nursing_home",
	],
	[/pharmac/, "amenity|healthcare", "pharmacy"],
	[/hotel|motel|lodging|hospitality/, "tourism", "hotel|motel|guest_house|hostel"],
	[/real estate|realtor/, "office", "estate_agent|property_management|real_estate"],
	[
		/contractor|construction|builder/,
		"office|craft",
		"construction_company|construction|builder|carpenter|contractor",
	],
	[/plumb/, "craft", "plumber"],
	[/electrician/, "craft", "electrician"],
	[/roof/, "craft", "roofer"],
	[/architect/, "office", "architect"],
	[/salon|hair|barber/, "shop", "hairdresser|beauty|barber"],
	[/spa|beauty/, "shop|leisure", "beauty|spa"],
	[/fitness|gym/, "leisure", "fitness_centre|sports_centre"],
	[/auto|car repair/, "shop", "car|car_repair|car_parts|tyres"],
	[/bakery|bakeries/, "shop", "bakery"],
	[/grocer|supermarket/, "shop", "supermarket|convenience|greengrocer"],
	[/retail|stores|shops/, "shop", "."],
	[/account|bookkeep/, "office", "accountant|tax_advisor"],
	[/legal|lawyer|attorney|law firm/, "office", "lawyer|notary"],
	[/insurance/, "office", "insurance"],
	[/bank|financ/, "office|amenity", "bank|financial|financial_advisor"],
	[/nonprofit|non-profit|charit/, "office", "ngo|association|charity|foundation"],
	[/church|worship/, "amenity", "place_of_worship"],
	[/education|school/, "amenity", "school|university|college|kindergarten"],
	[/childcare|daycare/, "amenity", "childcare|kindergarten"],
	[/veterinar/, "amenity", "veterinary"],
	[/technolog|software/, "office", "it|telecommunication|software"],
	[/manufactur|industr/, "industrial|man_made", "factory|works|manufacture"],
];
class SourceError extends Error {
	name = "SourceError";
}
const headers = { "User-Agent": "HandosProspectingStudio/1.0 (+https://handos.co)" };
const keyword = (value) =>
	value
		.toLowerCase()
		.replaceAll(/[^\p{L}\p{N} ]/gu, " ")
		.trim()
		.replaceAll(/ +/g, " ");
function selector(target) {
	const word = keyword(target);
	if (word.length < 2) {
		throw new SourceError("Enter a business name or category.");
	}
	if (target.startsWith('"') && target.endsWith('"')) {
		return '["name"~"' + word.replaceAll(" ", "[ _-]+") + '",i]';
	}
	const group = groups.find(([re]) => re.test(word));
	if (group) {
		const [, key, value] = group;
		if (!key.includes("|") && value !== ".") {
			return '["' + key + '"~"^(' + value + ')$"]["name"]';
		}
		return value === "."
			? '["' + key + '"]["name"]'
			: '[~"^(' + key + ')$"~"^(' + value + ')$"]["name"]';
	}
	const token = word.replace(/(?<!s)s$/, "").replaceAll(" ", "[ _-]+");
	return (
		'[~"^(name|office|shop|craft|amenity|tourism|healthcare|industrial|leisure)$"~"' +
		token +
		'",i]["name"]'
	);
}
function postal(zip) {
	const start = zipTable.indexOf("\n" + zip);
	if (start < 0) {
		return null;
	}
	const line = zipTable.slice(start + 6, zipTable.indexOf("\n", start + 1));
	const [town, lat, lng] = line.slice(2).split("|");
	return [town, line.slice(0, 2), Number(lat), Number(lng)];
}
const centers = Object.entries(metros).map(([code, town]) =>
	cities.find((c) => c[0] === town && c[1] === code),
);
function markets({ city, state, zip, page }) {
	if (zip) {
		const point = postal(zip);
		if (!point) {
			throw new SourceError("ZIP not found. Try a US city and state.");
		}
		return [point];
	}
	if (city) {
		const matches = cities.filter(
			(c) =>
				(!state || c[1] === state) &&
				keyword(c[0]) === (keyword(city) === "new york" ? "new york city" : keyword(city)),
		);
		if (!matches.length) {
			throw new SourceError("City not indexed. Try a nearby ZIP code.");
		}
		if (matches.length > 1 && !state) {
			throw new SourceError("Choose a state for this city.");
		}
		return matches.slice(0, 1);
	}
	if (state) {
		return centers.filter((c) => c[1] === state);
	}
	return centers.slice(page * 6, page * 6 + 6);
}
async function readListingResponse(response) {
	const reader = response.body.getReader();
	const decoder = new TextDecoder();
	let raw = "",
		bytes = 0;
	while (true) {
		const { done, value } = await reader.read();
		if (done) {
			break;
		}
		bytes += value.byteLength;
		if (bytes > 1_000_000) {
			await reader.cancel();
			throw Error("Source response too large");
		}
		raw += decoder.decode(value, { stream: true });
	}
	return JSON.parse(raw + decoder.decode());
}
function normalize(item, places, target) {
	if (
		!Number.isSafeInteger(item?.id) ||
		item.id <= 0 ||
		!["node", "way", "relation"].includes(item.type)
	) {
		return null;
	}
	if (Object.values(item.tags || {}).some((v) => typeof v !== "string" || v.length > 500)) {
		return null;
	}
	const tags = item.tags || {},
		{ lat, lon: lng } = item.center || item;
	if (!tags.name || !Number.isFinite(lat) || !Number.isFinite(lng)) {
		return null;
	}
	const near = places.reduce((a, b) =>
		Math.abs(lat - a[2]) + Math.abs(lng - a[3]) < Math.abs(lat - b[2]) + Math.abs(lng - b[3])
			? a
			: b,
	);
	const category = [
		"shop",
		"office",
		"healthcare",
		"craft",
		"amenity",
		"tourism",
		"leisure",
		"industrial",
	]
		.map((k) => tags[k])
		.find((t) => t && t !== "yes");
	const email = tags["contact:email"] || tags.email || "";
	const phone = tags["contact:phone"] || tags.phone || "";
	return {
		id: "osm-" + item.type + "-" + item.id,
		company: tags.name,
		lat,
		lng,
		city: tags["addr:city"] || near[0],
		state: tags["addr:state"] || near[1],
		nearby: !tags["addr:city"],
		inferredState: !tags["addr:state"],
		zip: tags["addr:postcode"] || "",
		address: [tags["addr:housenumber"], tags["addr:street"], tags["addr:unit"]]
			.filter(Boolean)
			.join(" "),
		category: category?.replaceAll("_", " ") || "",
		phone: phone.slice(0, 90),
		email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "",
		hours: tags.opening_hours || "",
		contact: "",
		target,
		source: "OpenStreetMap",
		url: "https://www.openstreetmap.org/" + item.type + "/" + item.id,
	};
}
async function directory(params, charge) {
	const places = markets(params);
	if (!places.length) {
		throw new SourceError("No more markets.");
	}
	const filter = selector(params.target);
	const statements = places.map(([, , lat, lng]) => {
		const d = places.length === 1 ? 0.05 : 0.022;
		const w = d / Math.cos((lat * Math.PI) / 180);
		const bbox = [lat - d, lng - w, lat + d, lng + w].map((x) => x.toFixed(5)).join(",");
		return "nwr(" + bbox + ")" + filter + ";out center " + (places.length === 1 ? 45 : 7) + ";";
	});
	const query = "[out:json][timeout:14];" + statements.join("");
	let payload;
	for (const host of ["ovp.dresel.systems/api-na", "overpass.private.coffee/api"]) {
		charge("source");
		try {
			const response = await fetch("https://" + host + "/interpreter", {
				method: "POST",
				headers,
				body: new URLSearchParams({ data: query }),
				signal: AbortSignal.timeout(16_000),
			});
			if (!response.ok) {
				await response.body?.cancel();
				continue;
			}
			const result = await readListingResponse(response);
			if (!result.remark && Array.isArray(result.elements)) {
				payload = result;
				break;
			}
		} catch {
			continue;
		}
	}
	if (!payload) {
		throw new SourceError(
			"The public map directory is busy. Retry in a moment, narrow the area, or choose Search by State Registration.",
		);
	}
	const found = payload.elements
		.slice(0, 45)
		.map((item) => normalize(item, places, params.target))
		.filter(Boolean);
	const leads = [...new Map(found.map((l) => [l.id, l])).values()];
	const nationwide = !params.state && !params.city && !params.zip;
	return {
		leads,
		more: nationwide && (params.page + 1) * 6 < centers.length,
		summary:
			"OpenStreetMap · Near " +
			places.map((c) => c[0] + ", " + c[1]).join(" · ") +
			(params.zip ? " · ZIP center " + params.zip : "") +
			" · " +
			(nationwide ? "Up to 7 listings per city" : "Up to 45 listings") +
			".",
	};
}
const quote = (v) => "'" + v.toUpperCase().replaceAll("'", "''").replaceAll(/[%_]/g, " ") + "'";
async function registry({ target, state, city, zip }, charge) {
	const co = state === "CO";
	if (!co && state !== "NY") {
		throw new SourceError("Select Colorado or New York for registration searches.");
	}
	const dataset = co
		? "https://data.colorado.gov/resource/4ykn-tg5h.json"
		: "https://data.ny.gov/resource/n9v6-gdp6.json";
	const [name, id, town, region, postalCode, type, date] = co
		? [
				"entityname",
				"entityid",
				"principalcity",
				"principalstate",
				"principalzipcode",
				"entitytype",
				"entityformdate",
			]
		: [
				"current_entity_name",
				"dos_id",
				"dos_process_city",
				"dos_process_state",
				"dos_process_zip",
				"entity_type",
				"initial_dos_filing_date",
			];
	const term = quote(target).slice(1, -1).trim();
	if (term.length < 2) {
		throw new SourceError("Enter at least two letters of a registered company name.");
	}
	const clauses = ["upper(" + name + ") like '%" + term + "%'"];
	if (co) {
		clauses.push("entitystatus='Good Standing'");
	}
	if (city) {
		clauses.push("upper(" + town + ")=" + quote(city));
	}
	if (zip) {
		clauses.push(postalCode + " like '" + zip + "%'");
	}
	const params = new URLSearchParams({
		$select: [name, id, town, region, postalCode, type, date].join(","),
		$where: clauses.join(" AND "),
		$order: date + " DESC",
		$limit: "40",
	});
	let rows;
	charge("source");
	try {
		const response = await fetch(dataset + "?" + params, {
			headers,
			signal: AbortSignal.timeout(18_000),
		});
		if (response.ok) {
			rows = await readListingResponse(response);
		}
	} catch {
		rows = null;
	}
	if (!Array.isArray(rows)) {
		throw new SourceError(
			"The state registry did not respond. Try a different keyword or retry later.",
		);
	}
	const source = co ? "Colorado SOS" : "New York DOS";
	return {
		summary:
			source +
			" · Up to 40 recent name matches · " +
			(co ? "Good standing · Principal city" : "Active filings · Service of process city") +
			" may differ from operating location.",
		more: false,
		leads: [
			...new Map(
				rows
					.slice(0, 40)
					.filter(
						(r) =>
							typeof r?.[name] === "string" &&
							r[name].trim() &&
							/^\d{1,24}$/.test(String(r[id])) &&
							Object.values(r).every((v) => typeof v === "string" && v.length <= 500),
					)
					.map((r) => [r[id], r]),
			).values(),
		].map((r) => ({
			id: state + "-" + r[id],
			company: r[name],
			source,
			registration: r[id],
			filed: r[date]?.slice(0, 10),
			category: r[type],
			city: r[town] || "",
			state: r[region] || "",
			zip: r[postalCode] || "",
			target,
			contact: "",
			email: "",
			url:
				dataset +
				"?" +
				new URLSearchParams({ $select: [name, id, type, date].join(","), [id]: r[id] }),
		})),
	};
}
export async function discover(params, charge) {
	return params.source === "registry" ? registry(params, charge) : directory(params, charge);
}
