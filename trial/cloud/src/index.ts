import { enabled, issuer } from "./agent-store";
import { remote, external } from "./remote";
import { DurableObject } from "cloudflare:workers";
import { handle } from "./api.js";
import html from "../ui/index.html?raw";
import studioTheme from "../ui/studio.css?raw";
import css from "../ui/style.css?raw";
import js from "../generated/client.js?raw";
import logo from "../../../public/handos-logo.svg?raw";
import leaflet from "../../../node_modules/leaflet/dist/leaflet.css?raw";
const assets = new Map([
	["/logo.svg", [logo, "image/svg+xml"]],
	["/leaflet.css", [leaflet, "text/css"]],
	["/", [html, "text/html"]],
	["/style.css", [css + "\n" + studioTheme, "text/css"]],
	["/client.js", [js, "text/javascript"]],
]);
export class Trial extends DurableObject<Record<string, string>> {
	async fetch(request: Request) {
		if (enabled(this.env) && external(new URL(request.url).pathname)) {
			return remote(request, this.ctx.storage, this.env);
		}
		return handle(request, this.ctx.storage, this.env);
	}
}
export default {
	async fetch(request: Request, _env: { REVISION: string }, ctx: ExecutionContext) {
		const url = new URL(request.url);
		const preview = enabled(_env),
			origin = issuer(_env);
		const workspace = preview && origin.startsWith("http:") ? "agents-preview-v1" : "workspace-v1";
		if (url.pathname === "/api/health" && request.method === "GET") {
			return Response.json(
				{ revision: _env.REVISION, agents: preview },
				{ headers: { "Cache-Control": "no-store" } },
			);
		}
		if (preview && url.origin !== origin) {
			return new Response(null, { status: 403 });
		}
		if (external(url.pathname) || url.pathname === "/agents") {
			if (!preview) {
				return new Response(null, { status: 404 });
			}
			if (external(url.pathname)) {
				return ctx.exports.Trial.getByName(workspace).fetch(request);
			}
		}
		const asset = assets.get(new URL(request.url).pathname);
		if (request.method === "GET" && asset) {
			return new Response(asset[0], {
				headers: {
					"Content-Type": asset[1] + "; charset=utf-8",
					"Cache-Control": "no-store",
					"Content-Security-Policy":
						"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://tile.openstreetmap.org; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
					"X-Content-Type-Options": "nosniff",
				},
			});
		}
		if (new URL(request.url).pathname === "/stripe/webhook" && request.method === "POST") {
			return ctx.exports.Trial.getByName(workspace).fetch(request);
		}
		if (
			(request.headers.has("Origin") &&
				request.headers.get("Origin") !== new URL(request.url).origin) ||
			request.method !== "POST" ||
			request.headers.get("X-Trial") !== "1" ||
			request.headers.get("Content-Type") !== "application/json"
		) {
			return Response.json({ error: "Unavailable" }, { status: 404 });
		}
		return ctx.exports.Trial.getByName(workspace).fetch(request);
	},
};
