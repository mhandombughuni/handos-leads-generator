import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import assert from "node:assert/strict";

const origin = process.env.PILOT_TEST_ORIGIN || "http://localhost:8792";
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
	throw Error("This test is local only.");
}
const browser = await chromium.launch({
	executablePath:
		process.env.CHROMIUM_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.setDefaultTimeout(20_000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.stack || e.message));
// Do not consume public map/discovery capacity during local verification.
await page.route("https://tile.openstreetmap.org/**", (route) => route.abort());
const click = (name) => page.getByRole("button", { name, exact: true }).first().click();
const fill = (name, value) => page.locator('[name="' + name + '"]').fill(value);
const stamp = crypto.randomUUID();
const password = "local-only-" + stamp;
const account = async (email) => {
	for (const [k, v] of Object.entries({
		email,
		password,
		code: parseEnv(readFileSync(".dev.vars", "utf8")).INVITE,
		company: "Cedar & Co",
		industry: "Marketing",
		targets: "Dentists, Hotels",
		offer: "Business marketing",
	})) {
		await fill(k, v);
	}
	await click("Create account");
	await page.getByRole("heading", { name: "Discover prospects" }).waitFor();
};
try {
	await page.goto(origin);
	await account(stamp + "@example.org");
	await page
		.getByRole("textbox", { name: "How can I help today?" })
		.fill("Find dentists near Fairfax, VA");
	await click("Ask assistant");
	await page.getByRole("region", { name: "Suggested search criteria" }).waitFor();
	await click("Use these criteria");
	assert.equal(await page.locator(".filters input").first().inputValue(), "dentists");
	assert.equal(await page.locator(".filters select").inputValue(), "VA");
	await click("Save search");
	await page.getByText("Search saved", { exact: true }).waitFor();
	for (let cycle = 0; cycle < 3; cycle++) {
		await click("Split view");
		await page.locator(".leaflet-container").waitFor();
		await click("List view");
	}
	await page.setViewportSize({ width: 390, height: 844 });
	await click("State registrations");
	assert.equal(
		await page.getByRole("button", { name: "Map view", exact: true }).isDisabled(),
		true,
	);
	await click("Business directory");
	await click("Company profile");
	await fill("objective", "Arrange a consultation");
	await click("Save profile");
	await page.getByText("Company updated", { exact: true }).waitFor();
	await click("Saved leads");
	await click("Add lead");
	for (const [k, v] of Object.entries({
		company: "Example Dental",
		contact: "Avery",
		email: "avery@example.org",
		phone: "",
		target: "Dentists",
		city: "Fairfax",
	})) {
		await fill(k, v);
	}
	await page.locator('select[name="state"]').selectOption("VA");
	await click("Save lead");
	await page.getByRole("button", { name: "Example Dental", exact: false }).first().waitFor();
	await page.getByRole("button", { name: "Example Dental", exact: false }).first().click();
	await page.getByText("Business details", { exact: true }).waitFor();
	await fill("draft", "Hello Avery, this is a simulated first message.");
	await click("Save draft & lead");
	await page.getByText("Draft saved", { exact: true }).waitFor();
	await page.locator("tbody input[type=checkbox]").first().check();
	await click("Review enrollment");
	await click("Enroll eligible leads");
	await page.getByRole("heading", { name: "Campaigns", exact: true }).waitFor();
	await page.getByRole("button", { name: /Run due messages/ }).click();
	await page.getByText("Due messages simulated.", { exact: true }).waitFor();
	await click("View activity");
	await page.getByText("Simulate a response", { exact: true }).waitFor();
	await click("Replied");
	await page
		.getByText(/· Replied ·/)
		.first()
		.waitFor();
	await click("Close");
	await click("Sequences");
	await page.getByRole("button", { name: /Day 3/ }).click();
	await click("Variant B");
	const subject = page.getByLabel("Subject", { exact: true });
	await subject.fill("New follow-up for {{company}}");
	await click("Save sequence");
	await page.getByText("Sequence saved", { exact: true }).waitFor();
	await click("Preview");
	await page.getByText("New follow-up for Example Dental", { exact: true }).waitFor();
	await click("Analytics");
	await page.getByRole("heading", { name: "Campaign analytics", exact: true }).waitFor();
	await page.getByText("Campaign performance", { exact: true }).waitFor();
	for (const width of [1440, 1024, 390]) {
		await page.setViewportSize({ width, height: 1000 });
		assert.ok(
			await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
			"No body overflow at " + width,
		);
	}
	await click("Company profile");
	assert.equal(await page.locator("[name=objective]").inputValue(), "Arrange a consultation");
	await click("Sign out");
	await page.getByRole("button", { name: "Create account", exact: true }).waitFor();
	await account("b-" + stamp + "@example.org");
	await click("Saved leads");
	assert.equal(await page.getByRole("button", { name: "Example Dental", exact: false }).count(), 0);
	assert.deepEqual(errors, []);
	process.stdout.write(
		"Local browser flow passed: criteria preview, save search, views, saved lead, enrollment, simulation, sequence, reporting, responsive sizing and account isolation.",
	);
} finally {
	await browser.close();
}
