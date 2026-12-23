import { webkit } from "playwright";
import assert from "node:assert/strict";
const browser = await webkit.launch();
try {
	const page = await browser.newPage({ viewport: { width: 1470, height: 980 } });
	page.setDefaultTimeout(45_000);
	const errors = [];
	page.on("pageerror", (e) => errors.push(e.message));
	await page.goto(
		process.env.TRIAL_CODE
			? "https://handos-prospect-trial.handostech.workers.dev/"
			: "http://localhost:8791/",
	);
	const click = (name) => page.getByRole("button", { name, exact: true }).first().click();
	const fill = (name, value) => page.locator('[name="' + name + '"]').fill(value);
	for (const [k, v] of Object.entries({
		email: crypto.randomUUID() + "@example.org",
		password: crypto.randomUUID(),
		code: process.env.TRIAL_CODE || "local-test-only-123456",
		company: "Acme Co",
		industry: "Construction",
		targets: "Corporate, Hotels",
		offer: "Commercial renovations",
	})) {
		await fill(k, v);
	}
	await click("Create account");
	await page.locator(".filters select").selectOption("VA");
	await page.getByPlaceholder("Any city").fill("Fairfax");
	await page.locator(".filters input").first().fill("Restaurants");
	await click("Search");
	await page.waitForSelector("tbody tr");
	await page.locator("tbody .link").first().click();
	await page.getByText("Business details").waitFor();
	await click("Close");
	await page.waitForSelector(".leaflet-interactive:visible");
	await page.waitForFunction(() => document.querySelectorAll(".leaflet-tile-loaded").length > 3);
	await page.waitForFunction(
		() => getComputedStyle(document.querySelector(".leaflet-tile-loaded")).opacity === "1",
	);
	assert.ok(
		await page
			.locator(".leaflet-overlay-pane svg")
			.first()
			.evaluate((el) => el.clientWidth > 300),
	);
	for (const width of [1470, 390]) {
		await page.setViewportSize({ width, height: 980 });
		await page.screenshot({ path: "/tmp/handos-" + width + ".png" });
		const sizes = await page
			.locator(".filters input,.filters select,.filters button")
			.evaluateAll((controls) => controls.map((c) => c.getBoundingClientRect().height));
		assert.deepEqual(sizes, [46, 46, 46, 46, 46]);
		assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
	}
	await page.setViewportSize({ width: 1470, height: 980 });
	await page.locator(".leaflet-interactive:visible").evaluateAll((nodes) => {
		const box = document.querySelector(".canvas").getBoundingClientRect();
		const target = nodes.find((n) => {
			const b = n.getBoundingClientRect();
			return b.x > box.left && b.right < box.right && b.top > box.top && b.bottom < box.bottom;
		});
		target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
	});
	await page.waitForFunction(() => Boolean(document.querySelector(".filters select").value));
	await page.getByLabel("Select page").check();
	await click("Review enrollment");
	await click("Enroll eligible leads");
	await page.getByRole("button", { name: /Run due messages/ }).click();
	await click("View activity");
	await click("Replied");
	await page
		.getByText(/· Replied ·/)
		.first()
		.waitFor();
	await click("Close");
	await click("Sequences");
	await click("Preview");
	await click("Analytics");
	await page.getByText("Campaign performance").waitFor();
	assert.deepEqual(errors, []);
	process.stdout.write("WebKit passed");
} finally {
	await browser.close();
}
