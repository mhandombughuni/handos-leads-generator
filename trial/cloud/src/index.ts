import { DurableObject } from "cloudflare:workers";
import { handle } from "./api.js";
import html from "../../index.html?raw";
import css from "../../style.css?raw";
import js from "../../client.js?raw";
const assets = new Map([
	["/", [html, "text/html"]],
	["/style.css", [css, "text/css"]],
	["/client.js", [js, "text/javascript"]],
]);
export class Trial extends DurableObject<{ INVITE: string }> {
	async fetch(request: Request) {
		return handle(request, this.ctx.storage.sql, this.env.INVITE);
	}
}
export default {
	async fetch(request: Request, _env: unknown, ctx: ExecutionContext) {
		const asset = assets.get(new URL(request.url).pathname);
		if (request.method === "GET" && asset) {
			return new Response(asset[0], {
				headers: {
					"Content-Type": asset[1] + "; charset=utf-8",
					"Cache-Control": "no-store",
					"Content-Security-Policy":
						"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
					"X-Content-Type-Options": "nosniff",
				},
			});
		}
		if (
			request.method !== "POST" ||
			request.headers.get("X-Trial") !== "1" ||
			request.headers.get("Content-Type") !== "application/json"
		) {
			return Response.json({ error: "Unavailable" }, { status: 404 });
		}
		return ctx.exports.Trial.getByName("workspace-v1").fetch(request);
	},
};
