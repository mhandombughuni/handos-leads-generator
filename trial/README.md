# Prospecting Studio trial

Use [the repository setup instructions](../README.md) and [Cloudflare review guide](cloud/REVIEW.md) for the current Worker, React client and SQLite-backed Durable Object. The review tests run locally, including when TRIAL_CODE is set. They never target the hosted trial.

The older Node preview in this directory is separate. It uses synthetic listings, a different database and independent sessions. Run `node trial/test.mjs` from the repository root for its temporary-database tests. Do not copy Mac databases or credentials into Cloudflare.
