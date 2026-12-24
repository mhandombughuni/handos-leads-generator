import { OAuthResourceServer } from "@cloudflare/workers-oauth-provider";
import { z } from "zod";
import { issuer, scopes, digest, secret, tables, disconnect } from "./agent-store";
import { database } from "./api";
import { setup, throttle } from "./limits";
import { serve } from "./agent-tools";
export const external = (path) =>
	path === "/mcp" || path.startsWith("/oauth/") || path.startsWith("/.well-known/oauth-");
const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
const reply = (data, status = 200) => Response.json(data, { headers, status });
function unique(form) {
	const values = Object.fromEntries(form);
	if (Object.keys(values).length !== form.size) {
		throw Error();
	}
	return values;
}
const callback = z
	.string()
	.max(300)
	.refine((s) => {
		const u = new URL(s);
		return (
			u.href === s &&
			["localhost", "127.0.0.1"].includes(u.hostname) &&
			u.protocol === "http:" &&
			u.port &&
			u.port !== "8794" &&
			!u.username &&
			!u.password &&
			!/[?#]/.test(s)
		);
	});
export async function remote(request, storage, env) {
	const origin = issuer(env),
		audience = origin + "/mcp";
	const url = new URL(request.url),
		path = url.pathname,
		db = storage.sql,
		sql = database(db),
		now = Date.now();
	if (
		url.origin !== origin ||
		(request.headers.has("Origin") && request.headers.get("Origin") !== origin)
	) {
		return reply({ error: "Forbidden" }, 403);
	}
	try {
		setup(db);
		tables(db);
		throttle(sql, "local-mcp", 240);
		if (path === "/mcp" || path === "/.well-known/oauth-protected-resource/mcp") {
			if (url.search) {
				throw Error();
			}
			const resource = new OAuthResourceServer({
				resourceMetadata: {
					resource: audience,
					authorization_servers: [origin],
					scopes_supported: scopes,
					bearer_methods_supported: ["header"],
				},
				validateToken: () => async (_, token) => {
					const grant = sql(
						"SELECT * FROM agent_grants WHERE token=? AND revoked=0 AND until>?",
					).get(digest(token), now);
					if (!grant) {
						return null;
					}
					return {
						audience: JSON.parse(grant.context).audience,
						expiresAt: Math.floor(grant.until / 1000),
						scope: grant.permissions.split(" "),
						props: { id: grant.id, owner: grant.owner },
					};
				},
				handler: {
					fetch(req, bindings, ctx) {
						if (req.method !== "POST") {
							return new Response(null, { status: 405, headers: { Allow: "POST" } });
						}
						return serve(req, { sql, storage, env: bindings, ...ctx.props });
					},
				},
			});
			return await resource.fetch(request, env, {});
		}
		if (request.method === "GET" && path === "/.well-known/oauth-authorization-server") {
			return reply({
				issuer: origin,
				authorization_endpoint: origin + "/oauth/authorize",
				token_endpoint: origin + "/oauth/token",
				registration_endpoint: origin + "/oauth/register",
				revocation_endpoint: origin + "/oauth/revoke",
				response_types_supported: ["code"],
				code_challenge_methods_supported: ["S256"],
				grant_types_supported: ["authorization_code"],
				token_endpoint_auth_methods_supported: ["none"],
				scopes_supported: scopes,
			});
		}
		throttle(sql, "oauth", 60);
		sql("DELETE FROM agent_events WHERE at<?").run(now - 86_400_000);
		sql("DELETE FROM agent_usage WHERE day<?").run(
			new Date(now - 86_400_000).toISOString().slice(0, 10),
		);
		sql("DELETE FROM agent_grants WHERE until<?").run(now - 86_400_000);
		sql("DELETE FROM agent_clients WHERE until<=?").run(now);
		sql("DELETE FROM agent_requests WHERE until<=?").run(now);
		if (path === "/oauth/authorize" && request.method === "GET") {
			const p = unique(url.searchParams);
			const client = sql("SELECT * FROM agent_clients WHERE id=?").get(p.client_id);
			if (
				!client ||
				!JSON.parse(client.redirect).includes(p.redirect_uri) ||
				p.resource !== audience ||
				p.response_type !== "code" ||
				p.code_challenge_method !== "S256" ||
				!p.state ||
				p.state.length > 512
			) {
				throw Error();
			}
			const permissions = z
				.array(z.enum(scopes))
				.min(1)
				.max(5)
				.parse((p.scope || "profile").split(" "));
			const challenge = z
				.string()
				.regex(/^[a-zA-Z0-9_-]{43}$/)
				.parse(p.code_challenge);
			const nonce = secret();
			sql("INSERT INTO agent_requests VALUES(?,?,?)").run(
				digest(nonce),
				JSON.stringify({
					name: client.name,
					client: client.id,
					redirect: p.redirect_uri,
					state: p.state,
					permissions: [...new Set(permissions)],
					challenge,
				}),
				now + 300_000,
			);
			return new Response(null, {
				status: 302,
				headers: { ...headers, Location: origin + "/#consent=" + nonce },
			});
		}
		if (
			request.method !== "POST" ||
			!(
				Number(request.headers.get("content-length")) > 0 &&
				Number(request.headers.get("content-length")) <= 8192
			)
		) {
			throw Error();
		}
		const type = request.headers.get("content-type")?.split(";")[0];
		if (path === "/oauth/register" && type === "application/json") {
			const p = z
				.object({
					client_name: z
						.string()
						.regex(/^[\w .()-]{1,60}$/)
						.default("Local client"),
					redirect_uris: z.array(callback).min(1).max(4),
					token_endpoint_auth_method: z.literal("none").optional(),
				})
				.parse(await request.json());
			if (
				env.STAGE === "demo" &&
				p.redirect_uris.some((value) => {
					const dest = new URL(value);
					return (
						dest.hostname !== "127.0.0.1" ||
						Number(dest.port) < 1024 ||
						dest.pathname !== "/callback"
					);
				})
			) {
				throw Error();
			}
			const id = crypto.randomUUID();
			sql("INSERT INTO agent_clients VALUES(?,?,?,?)").run(
				id,
				p.client_name,
				JSON.stringify(p.redirect_uris),
				now + 86_400_000,
			);
			return reply(
				{
					...p,
					client_id: id,
					grant_types: ["authorization_code"],
					response_types: ["code"],
					token_endpoint_auth_method: "none",
				},
				201,
			);
		}
		if (type !== "application/x-www-form-urlencoded") {
			throw Error();
		}
		const p = unique(new URLSearchParams(await request.text()));
		if (path === "/oauth/revoke") {
			const g = sql("SELECT id,owner FROM agent_grants WHERE token=?").get(digest(p.token));
			if (g) {
				disconnect(sql, g.id, g.owner);
			}
			return reply({});
		}
		if (path === "/oauth/token") {
			const grant = sql(
				"SELECT * FROM agent_grants WHERE code=? AND client=? AND revoked=0 AND until>?",
			).get(digest(p.code), p.client_id, Date.now());
			const c = JSON.parse(grant?.context || "{}");
			if (
				!grant ||
				p.grant_type !== "authorization_code" ||
				p.resource !== audience ||
				c.audience !== audience ||
				p.redirect_uri !== c.redirect ||
				!p.code_verifier ||
				!/^[A-Za-z0-9._~-]{43,128}$/.test(p.code_verifier) ||
				digest(p.code_verifier) !== c.challenge
			) {
				return reply({ error: "invalid_grant" }, 400);
			}
			const token = secret(),
				seconds = z.coerce.number().int().min(2).max(3600).parse(env.AGENT_SECONDS);
			sql("UPDATE agent_grants SET code=NULL,token=?,until=? WHERE id=?").run(
				digest(token),
				Date.now() + seconds * 1000,
				grant.id,
			);
			return reply({
				access_token: token,
				token_type: "Bearer",
				scope: grant.permissions,
				expires_in: seconds,
			});
		}
		return reply({ error: "Not found" }, 404);
	} catch (error) {
		return reply({ error: "invalid_request" }, error?.name === "Limit" ? 429 : 400);
	}
}
