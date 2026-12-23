import { build } from "esbuild";
import { mkdirSync, writeFileSync } from "node:fs";
import zipcodes from "zipcodes";
mkdirSync("generated", { recursive: true });
const zips = Object.values(zipcodes.codes)
	.filter((x) => x.country === "US")
	.map((x) => x.zip + x.state + x.city + "|" + x.latitude + "|" + x.longitude);
writeFileSync("generated/zips.txt", "\n" + zips.join("\n") + "\n");
await build({
	entryPoints: ["ui/main.jsx"],
	bundle: true,
	jsx: "automatic",
	minify: true,
	define: { "process.env.NODE_ENV": '"production"' },
	outfile: "generated/client.js",
});
