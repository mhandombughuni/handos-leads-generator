import Stripe from "stripe";
import { z } from "zod";
import { quotas } from "./limits";
const config = z.strictObject({ price: z.string().startsWith("price_"), limits: quotas });
export function billing(env) {
	if (env.STRIPE_TEST !== "true" || !["local", "staging"].includes(env.STAGE)) {
		return null;
	}
	if (
		!env.STRIPE_TEST_KEY?.startsWith("sk_test_") ||
		!env.STRIPE_WEBHOOK_SECRET?.startsWith("whsec_")
	) {
		throw Error("Invalid test configuration");
	}
	return {
		stripe: new Stripe(env.STRIPE_TEST_KEY, {
			httpClient: Stripe.createFetchHttpClient(),
			maxNetworkRetries: 0,
			timeout: 8000,
		}),
		secret: env.STRIPE_WEBHOOK_SECRET,
		plan: config.parse(JSON.parse(env.TEST_PLAN)),
	};
}
export function billingTables(db) {
	db.exec(`CREATE TABLE IF NOT EXISTS subscriptions(owner INTEGER PRIMARY KEY,customer TEXT UNIQUE,subscription TEXT UNIQUE,status TEXT DEFAULT 'none',price TEXT,updated INTEGER DEFAULT 0,expires INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS stripe_events(id TEXT PRIMARY KEY,received INTEGER);`);
}
export function entitled(row, plan) {
	if (
		!row ||
		!["active", "trialing"].includes(row.status) ||
		row.price !== plan.price ||
		row.expires <= Date.now() / 1000
	) {
		return null;
	}
	return plan.limits;
}
export async function webhook(raw, signature, service, storage, sql) {
	const event = await service.stripe.webhooks.constructEventAsync(
		raw,
		signature,
		service.secret,
		300,
		Stripe.createSubtleCryptoProvider(),
	);
	if (event.livemode !== false) {
		throw Error("Test only");
	}
	if (
		![
			"customer.subscription.updated",
			"customer.subscription.created",
			"customer.subscription.deleted",
		].includes(event.type)
	) {
		return;
	}
	const sub = event.data.object;
	if (sub.livemode !== false || sub.object !== "subscription") {
		throw Error("Wrong mode");
	}
	storage.transactionSync(() => {
		if (!sql("INSERT OR IGNORE INTO stripe_events VALUES(?,?)").run(event.id, Date.now()).changes) {
			return;
		}
		// Bind customer and subscription out of band; never accept a workspace from webhook metadata.
		const row = sql("SELECT * FROM subscriptions WHERE customer=? AND subscription=?").get(
			sub.customer,
			sub.id,
		);
		if (!row || event.created < row.updated || row.status === "canceled") {
			return;
		}
		const item = sub.items?.data?.length === 1 ? sub.items.data[0] : null;
		const status = event.type.endsWith(".deleted") ? "canceled" : sub.status;
		if (event.created === row.updated && ["active", "trialing"].includes(status)) {
			return;
		}
		sql("UPDATE subscriptions SET status=?,price=?,updated=?,expires=? WHERE owner=?").run(
			status,
			item?.price?.id || "",
			event.created,
			item?.current_period_end || 0,
			row.owner,
		);
	});
}
