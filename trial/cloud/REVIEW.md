# Prospecting Studio review guide

This local branch starts at prospecting-studio b01b3ec. The live demo has not been updated. Use the [root setup](../../README.md). Never use production credentials here.

## Implementation log

- Added a profile-aware planner and evidence ranking. The single prompt accepts questions such as “How should I qualify leads?” and offers profile-based next steps without changing existing results. For discovery, the assistant proposes one editable search, alternatives, geography and strategy. Only confirmation calls discovery. Local rules handle common phrases and ask about ambiguity. More complex briefs can require manual edits.
- Added server-side [Workers AI REST](https://developers.cloudflare.com/workers-ai/get-started/rest-api/) support with one [allowlisted model](https://developers.cloudflare.com/workers-ai/models/llama-3.3-70b-instruct-fp8-fast/), [structured responses](https://developers.cloudflare.com/workers-ai/features/json-mode/), strict validation, 10-second timeout and labeled fallback. A second AI processor would add another privacy and cost review, so OpenAI is omitted.
- Model inputs include the profile, goal and brief or search criteria. For assessment, listing text stays out of the prompt. The model selects constrained outreach angles from match flags. The server builds drafts and assigns up to 40 points for category overlap or 20 for a name alone, 25 for reported geography, 20 for audience overlap and 15 for a contact channel. Confidence describes coverage. Verify source claims and draft text manually. A filing address can differ from an operating site.
- Added comparison, dismissal, restoration, saved drafts, usage reporting, session revocation, JSON export and deletion of unsaved leads and caches. Saved work, campaign history and accounting remain. No contact enrichment, email or SMS transport is present in this Worker.
- Added membership checks, reservations, request throttles, source selection and test billing. Patched dependencies in both lockfiles. Root and Worker npm audits reported zero known vulnerabilities at review time. Recheck advisories before any release.

## Assistant tasks

- Ask “Where are my saved leads?” or type “Help” for suggested destinations. Use Ask assistant to return from other tabs.
- Try “Pull a suggested list of 3 dentists from Fairfax, VA”. Select Use these criteria, review the editable filters and confirm. This uses one discovery and one assessment on cache misses. The shortlist ranks the current page, excludes dismissed entries and leaves the complete results table available. Use one city, state or ZIP per request. Location-only lists default to the first target in the company profile.
- Ask “Rewrite my email to be warmer” and choose a lead. The browser uses the saved draft or the current campaign template. Review the proposal, undo or edit it, then save explicitly. Tone controls also work on unsaved text in the lead editor. Rewrite rules can omit details when shortening. They do not send messages or change campaign templates.
- Navigation and tone controls use local rules. The optional staging model supports planning and assessment. Avoid including sensitive content in the prompt.

## Verify locally

From trial/cloud with the local server running in another terminal and a local-only .dev.vars file, run

```sh
npm run check
npm test -- --run
node isolated-test.mjs
npm run build
node smoke.mjs
npm exec playwright install webkit
node browser-test.mjs
node pilot-browser-test.mjs
```

The first two commands generate client files and types. The isolated suite uses in-memory SQLite, stubbed external calls and synthetic signed events. The three test scripts targeting localhost create fictional accounts in the local simulator. WebKit substitutes neutral tiles and Chrome blocks public tiles. The pilot test uses the Mac Chrome installation or CHROMIUM_PATH. Screenshots are saved under /tmp. Avoid parallel build and browser runs. The legacy root package has separate npm test and npm run typecheck commands.

- [ ] Use a fictional company with an offer, audience, territory and objective. Request hotels in Denver, CO. Check the simulated label and edit the filters before confirmation. Try a vague brief, an unsupported registry state and an empty result using a stub.
- [ ] Inspect map selection and five aligned controls at 390 and 1470 px. Local fixtures are illustrative, with eight records per supported query. They do not reproduce nationwide coverage or validate real addresses.
- [ ] Analyze, expand, compare, dismiss, restore, save and edit a draft. Check facts, unknowns and explanations. Run a simulated campaign, mark a reply, inspect sequences and analytics.
- [ ] With a second account, check that records, campaigns, drafts, exported data, dismissals and cached responses stay separate. Revoke sessions and verify reauthentication. Clear only fictional unsaved data.
- [ ] Exercise depleted quotas, retries, overlapping calls, malformed model output and signed, duplicate, tampered and canceled test events. Before release add a managed-identity test, real staging provider tests, accessibility review and recovery drill.

## Configuration and release control

| Purpose                           | Environment names                                            |
| --------------------------------- | ------------------------------------------------------------ |
| Required Worker invitation secret | INVITE                                                       |
| Optional local test override      | TRIAL_CODE                                                   |
| Build settings                    | STUDIO_STAGE, STUDIO_QUOTAS, STUDIO_MODEL                    |
| Staging switches                  | ENABLE_PUBLIC_SOURCES, ENABLE_WORKERS_AI, ENABLE_STRIPE_TEST |
| Optional staging AI secrets       | AI_ACCOUNT_ID, AI_TOKEN                                      |
| Optional staging Stripe secrets   | STRIPE_TEST_KEY, STRIPE_WEBHOOK_SECRET, TEST_PLAN            |
| Derived Worker bindings           | STAGE, SOURCES, QUOTAS, AI_MODEL, AI_ENABLED, STRIPE_TEST    |

Keep secrets in the appropriate environment's secret store. Rotate the shared invitation secret to end new registrations with the old code. Existing accounts retain access. Never put secrets in build variables, logs or browser bundles.

| Stage           | Behavior                                                                                                  |
| --------------- | --------------------------------------------------------------------------------------------------------- |
| local (default) | Separate simulator, fixtures, simulated assistant and campaigns                                           |
| demo            | Existing trial Worker name and workspace-v1, bounded public sources and simulated assistant and campaigns |
| staging         | Separate Worker name, providers off unless individually enabled, AI also needs budgets                    |
| production      | Placeholder name, source and API access disabled. Do not deploy                                           |

For an approved staging release only, select staging via STUDIO_STAGE, verify the Cloudflare account, Worker name, secrets, flags and separate storage namespace, then run npm run build and inspect the artifact. The project release command is npm run deploy with the same explicit stage. Never run it by default. Obtain a separate approval before targeting demo, record the previous version and backup, then verify the release on a disposable invited account. Production remains blocked. Follow AGENTS.md for any future production work, including revision reporting, which this Worker still needs.

## Usage and estimated cost

STUDIO_QUOTAS accepts a JSON object. UTC daily defaults per workspace are search 40, source 70, assistant 40, ai 12 and enrichment 0. Each source attempt counts, including the second Overpass host. Identical latest searches and assistant responses are cached for ten minutes per owner. One lookup runs per owner and four across the current shared object. Login and account operations have minute throttles. The ledger charges before network operations, including failures. The profile shows today's counts and reservations.

budget and globalBudget default to zero in integer micro-US dollars. Each model attempt reserves 4,000 against both atomically. Input data is bounded at 6,500 UTF-8 bytes and output at 320 tokens. Hard stops apply to reservations in this object. They cannot cap the Cloudflare account invoice. Reconcile usage, enforce provider-side limits and centralize global reservations before sharding.

| Operation          | Illustrative marginal cost                                                                                                                                                                                     |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Successful search  | $0 external lookup fee for fixtures or current public sources within free allowances. A model-assisted plan with 600 input and 160 output tokens adds about $0.000536. Nationwide pages are separate searches. |
| One recommendation | Rules cost $0 in model fees. A batch of eight at 1,800 input and 200 output tokens costs about $0.000978 total, or $0.000122 per recommendation.                                                               |
| Contact enrichment | Disabled, $0 spent, no successful enrichment measured. For planning only, a hypothetical $0.01 per attempt at 80% yield costs $0.0125 per successful contact. Obtain a licensed quote.                         |

Examples use [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) of $0.293 and $2.253 per million input and output tokens before allowances. Divide total attempt costs by successes including retries. Actual tokens, map licensing, storage, request and compute overhead vary. See [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/). No paid capacity was provisioned.

## Data rights and operational limits

- [OSM data](https://www.openstreetmap.org/copyright) requires attribution and ODbL compliance. Preserve source links and notices in exports. Review share-alike requirements before distributing derived databases. Follow the [tile policy](https://operations.osmfoundation.org/policies/tiles/) including visible attribution, browser caching and no prefetch or bulk downloads. Public tiles have no guaranteed capacity.
- [Dresel](https://ovp.dresel.systems/faq.html) and [Private Coffee](https://overpass.private.coffee/) provide shared Overpass capacity under fair-use limits. Avoid personal details in queries. Nationwide directory sampling covers up to six markets per page. Use licensed or self-hosted data and tiles with contractual limits before commercial scale. Add adapters behind src/provider.js with validated fields, source URLs, capture times, request accounting and retention terms.
- [Colorado business entities](https://data.colorado.gov/Business/Business-Entities-in-Colorado/4ykn-tg5h/about_data) uses good-standing records. Public-domain metadata does not settle presentation obligations. Install and verify the required [Colorado disclaimer text](https://data.colorado.gov/terms) for display and redistribution before public release. A link alone is insufficient.
- [New York active corporations](https://data.ny.gov/Economic-Development/Active-Corporations-Beginning-1800/n9v6-gdp6/about_data) uses service-of-process geography. The [Open NY terms](https://data.ny.gov/dataset/OPEN-NY-Terms-Of-Use/77gx-ii52) grant revocable use, reserve protected materials and require notices to be preserved. Review downstream commercial reuse and avoid government marks or implied endorsement.
- Credit [GeoNames](https://www.geonames.org/) under CC BY 4.0 for the adapted city index and retain the [ZIP license](ZIP-LICENSE.txt). Verify notices across all export formats, the model license, processor terms and privacy disclosures before activation. A public contact listing gives no permission to send marketing.

## Commercial blockers and rollback

1. Replace demo passwords with managed OIDC, verified email and provider recovery. Bind issuer and subject to an internal identity. Exchange single-use, hashed, email-bound expiring invitations transactionally. Revoke sessions on recovery or membership removal. Shared signup can reveal registration through success versus failure. Current tests establish specific access denials, not absence of all inference or timing channels.
2. Today one SQLite Durable Object owns all workspaces. Owner-only memberships preserve legacy numeric IDs. This keeps synchronous accounting but shares contention and failure risk. Create a separate identity directory and random workspace IDs, enforce role and membership on each call, and route server-side to one object per workspace. Reauthorize queued work and webhook bindings. Normalize the growing campaign JSON and paginate exports.
3. Before migration, record version, counts, hashes and a [SQLite recovery bookmark](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/). Make an encrypted access-controlled logical backup and test restoration in isolation. Freeze writes per workspace, copy scoped rows including history, billing bindings and usage, compare hashes and test isolation. Cut over a canary via a routing flag, retaining the original read-only. On failure freeze again, reconcile post-cutover writes, revert routing and Worker version, then verify counts and sessions. Shared-object point-in-time recovery affects all tenants. Never restore over unrelated workspaces. No migration or recovery drill has run.
4. Set retention schedules for cache rows, stale searches, sessions, audit events and backups. Add verified full erasure with legal holds and deletion receipts. Monitor aggregate latency, 429s, provider failures, fallback share, storage growth and cost variance without logging prompts, records or secrets. Add alerts, restore drills and independent access review.
5. Stripe staging accepts one configured test price and limits in TEST_PLAN. Prebind test customer and subscription IDs to a workspace before events. Verify [signatures](https://docs.stripe.com/webhooks/signature) at /stripe/webhook and subscribe to created, updated and deleted [subscription events](https://docs.stripe.com/billing/subscriptions/webhooks). Only matching current active or trialing subscriptions qualify. Configure return URL and cancellation in the [test portal](https://docs.stripe.com/customer-management/integrate-customer-portal). Checkout, automated provisioning, reconciliation, portal navigation and live payments remain unvalidated or absent.
6. Keep campaigns simulated. Any future delivery service requires separate authorization, sender verification, consent where required, unsubscribe and suppression enforcement, audit trails and compliance review. No automatic outreach or cold SMS.
