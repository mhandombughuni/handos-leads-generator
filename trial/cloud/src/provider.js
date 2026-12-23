import { discover } from "./discovery";
import { fixtures } from "./fixtures";
export function sourceFor(env) {
	if (env.STAGE === "local" && env.SOURCES === "fixtures") {
		return fixtures;
	}
	if (["demo", "staging"].includes(env.STAGE) && env.SOURCES === "public") {
		return discover;
	}
	throw Error("No licensed data provider configured");
}
