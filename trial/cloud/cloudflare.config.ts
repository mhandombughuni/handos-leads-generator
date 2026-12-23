import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };
export default defineConfig({
	worker: {
		name: "handos-prospect-trial",
		compatibilityDate: "2026-12-17",
		compatibilityFlags: ["nodejs_compat"],
		entrypoint,
		exports: { Trial: exports.durableObject({ storage: "sqlite" }) },
		env: { INVITE: bindings.secret() },
	},
});
