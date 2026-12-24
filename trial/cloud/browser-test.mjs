import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { webkit } from "playwright";
import assert from "node:assert/strict";
const browser = await webkit.launch();
try {
	const page = await browser.newPage({ viewport: { width: 1470, height: 980 } });
	page.setDefaultTimeout(8000);
	const errors = [];
	const capture = async (name, selector) => {
		for (const width of [390, 1470]) {
			await page.setViewportSize({ width, height: 980 });
			await page
				.locator(selector)
				.first()
				.evaluate((el) => el.scrollIntoView({ block: "start" }));
			await page.evaluate(() => window.scrollBy(0, -(innerWidth < 650 ? 148 : 90)));
			await page.screenshot({
				animations: "disabled",
				path: "/tmp/wix-" + name + "-" + width + ".png",
			});
			assert.ok(
				await page.evaluate(
					() =>
						document.documentElement.scrollWidth <= innerWidth &&
						[...document.querySelectorAll("dialog")].every(
							(d) => d.scrollWidth <= d.clientWidth + 1,
						),
				),
				name + " overflow at " + width,
			);
		}
	};
	page.on("pageerror", (e) => errors.push(e.message));
	await page.route("**/*", (route) => {
		const url = new URL(route.request().url());
		if (url.hostname === "localhost") {
			return route.continue();
		}
		if (url.hostname === "tile.openstreetmap.org") {
			return route.fulfill({
				contentType: "image/svg+xml",
				body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#edf1f5"/></svg>',
			});
		}
		return route.abort();
	});
	await page.goto("http://localhost:8792/");
	const click = (name) => page.getByRole("button", { name, exact: true }).first().click();
	const fill = (name, value) => page.locator('[name="' + name + '"]').fill(value);
	for (const [k, v] of Object.entries({
		email: crypto.randomUUID() + "@example.org",
		password: crypto.randomUUID(),
		code: process.env.TRIAL_CODE || parseEnv(readFileSync(".dev.vars", "utf8")).INVITE,
		company: "Acme Co",
		industry: "Construction",
		targets: "Corporate, Hotels",
		offer: "Commercial renovations",
	})) {
		await fill(k, v);
	}
	await click("Create account");
	const prompt = page.getByLabel("How can I help today?");
	await prompt.waitFor();
	await page.locator(".leaflet-container").waitFor();
	for (const [width, height] of [
		[1440, 723],
		[768, 1024],
		[390, 844],
		[1470, 980],
	]) {
		await page.setViewportSize({ width, height });
		const mapHeight = await page
			.locator(".canvas")
			.evaluate((el) => el.getBoundingClientRect().height);
		assert.ok(
			Math.abs(
				mapHeight -
					Math.min(width > 850 ? 500 : 460, Math.max(width > 850 ? 450 : 310, height * 0.52)),
			) < 1,
		);
		assert.ok(
			await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
			"Workspace overflow at " + width,
		);
	}
	await click("Recenter");
	await capture("assistant", ".advisor");
	assert.equal(await page.locator(".leaflet-container").count(), 1);
	assert.equal(
		await page.getByRole("button", { name: /^(View map|Map view|List view|Split view)$/i }).count(),
		0,
	);
	assert.ok(
		await page.locator(".canvas").evaluate((el) => el.getBoundingClientRect().top < innerHeight),
	);
	assert.equal(await page.locator(".brief input").count(), 1);
	await prompt.fill("Where can I see analytics?");
	await click("Ask assistant");
	await click("Open Analytics");
	await page.getByText("Campaign performance").waitFor();
	await click("Ask assistant");
	await prompt.fill("Pull a suggested list of 3 dentists from Fairfax, VA");
	await click("Ask assistant");
	await page.getByText(/rank up to 3 matches/).waitFor();
	await click("Use these criteria");
	await page.locator(".leaflet-container").waitFor();
	await click("Confirm & search");
	await page.waitForSelector(".matches article");
	await page.waitForSelector(".map .leaflet-interactive");
	assert.equal(await page.locator(".matches article").count(), 3);
	await prompt.fill("How should I qualify leads?");
	await click("Ask assistant");
	await page.getByText("Prioritize evidence of fit before contact availability.").waitFor();
	assert.equal(await page.locator(".proposal li").count(), 3);
	assert.ok((await page.locator("tbody tr").count()) > 0);
	await prompt.fill("Find hotels in Denver, CO");
	await click("Ask assistant");
	await page.getByText("Review the search fields below").waitFor();
	assert.ok((await page.locator("tbody tr").count()) > 0);
	await click("Use these criteria");
	await page.locator(".leaflet-container").waitFor();
	assert.equal(await page.locator("tbody tr").count(), 0);
	assert.equal(await page.locator(".filters select").inputValue(), "CO");
	await page.locator(".filters select").selectOption("VA");
	await page.getByPlaceholder("Any city").fill("Fairfax");
	await page.locator(".filters input").first().fill("Restaurants");
	await click("Confirm & search");
	await page.waitForSelector("tbody tr");
	const count = await page.locator("tbody tr").count();
	await prompt.fill("How do I approach these businesses?");
	await click("Ask assistant");
	await page.getByText("Open with a question about their priorities.").waitFor();
	assert.equal(await page.locator("tbody tr").count(), count);
	await click("Analyze current results");
	await page.waitForSelector(".matches article");
	for (const width of [390, 1470]) {
		await page.setViewportSize({ width, height: 980 });
		await page.locator(".advice").evaluate((el) => el.scrollIntoView({ block: "start" }));
		assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
		await page.screenshot({ path: "/tmp/advice-" + width + ".png" });
	}
	await click("Show all matches");
	assert.equal(await page.locator(".matches article").count(), 8);
	await click("Show top six");
	await click("Compare");
	await click("Compare");
	assert.equal(await page.locator(".matches article").count(), 2);
	await click("Clear comparison");
	await click("Dismiss");
	await page.getByText("Dismissed", { exact: true }).first().waitFor();
	await click("Show dismissed");
	await click("Restore");
	await page.getByText("Restored", { exact: true }).first().waitFor();
	await click("Show recommendations");
	await click("Review draft");
	assert.ok(
		(await page.locator("dialog textarea").inputValue()).includes("Commercial renovations"),
	);
	await click("Save draft & lead");
	await page.locator("dialog").waitFor({ state: "detached" });
	await prompt.fill("Rewrite my email to be warmer");
	await click("Ask assistant");
	await page.locator(".proposal button").filter({ hasText: "Saved draft" }).first().click();
	const draft = page.locator("dialog textarea");
	assert.ok((await draft.inputValue()).includes("Warm regards"));
	await click("Undo rewrite");
	assert.ok(!(await draft.inputValue()).includes("Warm regards"));
	await draft.fill("Hello team,\n\nCan we discuss the spring launch?\n\nBest,\nAcme");
	await click("Formal");
	assert.ok((await draft.inputValue()).includes("spring launch"));
	await click("Close");
	await page.locator("tbody .link").first().click();
	await page.getByText("Business details").waitFor();
	await capture("drawer", "dialog");
	await click("Close");

	await page.waitForSelector(".leaflet-interactive:visible");
	await page.waitForSelector("tbody tr");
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
		await page.locator(".advisor").scrollIntoViewIfNeeded();
		await page.screenshot({ path: "/tmp/handos-" + width + ".png" });
		const sizes = await page
			.locator(".filters input,.filters select,.filters button")
			.evaluateAll((controls) => controls.map((c) => c.getBoundingClientRect().height));
		assert.deepEqual(sizes, [46, 46, 46, 46, 46]);
		assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
	}
	await page.setViewportSize({ width: 1470, height: 980 });
	// Wait for Leaflet's ResizeObserver to reposition markers after the mobile viewport.
	await page.waitForFunction(() => {
		const nodes = Array.from(document.querySelectorAll(".leaflet-interactive"));
		const box = document.querySelector(".canvas").getBoundingClientRect();
		const target = nodes.find((n) => {
			const b = n.getBoundingClientRect();
			return b.x > box.left && b.right < box.right && b.top > box.top && b.bottom < box.bottom;
		});
		if (!target) {
			return false;
		}
		target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
		return true;
	});
	await page.waitForFunction(() => Boolean(document.querySelector(".filters select").value));
	await page.locator("dialog.drawer").waitFor();
	await click("Close");

	await page.getByLabel("Select page").check();
	await capture("list", ".pilot-board");
	await click("Review enrollment");
	await click("Enroll eligible leads");
	await capture("campaigns", 'main[data-screen="2"]');
	await page.getByRole("button", { name: /Run due messages/ }).click();
	await click("View activity");
	await click("Replied");
	await page
		.getByText(/· Replied ·/)
		.first()
		.waitFor();
	await click("Close");
	await click("Sequences");
	await capture("sequence", ".pilot-sequence");
	await click("Variant B");
	await page.locator(".touch").nth(1).click();
	await click("Warmer");
	await click("Undo rewrite");
	await click("Save sequence");
	await page.getByText("Sequence saved", { exact: true }).waitFor();
	await click("Preview");
	await click("Analytics");
	await capture("analytics", "main");
	assert.equal(await page.locator(".trendKeys b").nth(1).textContent(), "1");
	await page.getByText("Campaign performance").waitFor();
	await click("Company profile");
	await capture("profile", "main");
	await click("Saved leads");
	await capture("saved", ".pilot-board");
	assert.deepEqual(errors, []);
	process.stdout.write("WebKit passed");
} finally {
	await browser.close();
}
