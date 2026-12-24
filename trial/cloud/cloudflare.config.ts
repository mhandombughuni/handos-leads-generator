import process from "node:process";
import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };
const names: Record<string, string> = {
	local: "handos-ai-local",
	demo: "handos-prospect-trial",
	staging: "handos-ai-staging",
	production: "handos-commercial-disabled",
};
const stage = process.env.STUDIO_STAGE || "local";
if (!Object.hasOwn(names, stage)) {
	throw Error("Unknown stage");
}
const agents =
	(stage === "local" || stage === "demo") && process.env.ENABLE_CONNECTED_AGENTS === "true";
const ai = stage === "staging" && process.env.ENABLE_WORKERS_AI === "true";
const stripe = stage === "staging" && process.env.ENABLE_STRIPE_TEST === "true";
export default defineConfig({
	worker: {
		name: agents && stage === "local" ? "handos-agents-local" : names[stage],
		compatibilityDate: "2026-12-17",
		compatibilityFlags: ["nodejs_compat"],
		entrypoint,
		exports: { Trial: exports.durableObject({ storage: "sqlite" }) },
		env: {
			STAGE: bindings.text(stage),
			REVISION: bindings.text(process.env.STUDIO_REVISION || "local"),
			AGENTS: bindings.text(String(agents)),
			AGENT_CAP: bindings.text("30"),
			AGENT_SECONDS: bindings.text(process.env.AGENT_TEST_TTL || "3600"),
			INVITE: bindings.secret(),
			SOURCES: bindings.text(
				stage === "local"
					? "fixtures"
					: stage === "demo" ||
						  (stage === "staging" && process.env.ENABLE_PUBLIC_SOURCES === "true")
						? "public"
						: "off",
			),
			QUOTAS: bindings.text(process.env.STUDIO_QUOTAS || "{}"),
			AI_MODEL: bindings.text(
				process.env.STUDIO_MODEL || "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
			),
			AI_ENABLED: bindings.text(String(ai)),
			STRIPE_TEST: bindings.text(String(stripe)),
			...(ai ? { AI_ACCOUNT_ID: bindings.secret(), AI_TOKEN: bindings.secret() } : null),
			...(stripe
				? {
						STRIPE_TEST_KEY: bindings.secret(),
						STRIPE_WEBHOOK_SECRET: bindings.secret(),
						TEST_PLAN: bindings.secret(),
					}
				: null),
		},
	},
});
