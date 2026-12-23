# Handos client trial

The legacy local Node 22 preview uses the repository's GeoNames city index and Zod. It never loads production configuration or sends mail. It generates sample companies from the selected customer type. Nationwide results include one example per state and DC. City searches use a partial match on the local index, which excludes some small towns. Use test data and a unique trial password. Email ownership is not verified.

Run `node trial/test.mjs` from the checkout. Tests use a temporary database.

## Hosted trial

The public demo runs at https://handos-prospect-trial.handostech.workers.dev independently of the Mac. It uses a fresh SQLite-backed Durable Object. The Node server and Cloudflare deployment share the frontend but have independent databases and sessions. Do not upload the Mac database or commit credentials.

From trial/cloud with Node 24, run `npm ci`, `npm run check`, and `npm test -- --run`. For local testing use a dummy INVITE in .dev.vars, launch `npm run dev -- --port 8791` and run `node smoke.mjs` with TRIAL_CODE matching the dummy invitation. The smoke test registers two synthetic accounts. For redeployment use `npm run deploy -- --dry-run` then `npm run deploy -- --secrets-file ../../data/trial/worker.env` with the ignored INVITE secret file and authenticated Cloudflare CLI.

## Legacy local hosting on this Mac

The launcher uses anonymous SSH forwarding through Pinggy. The free session expires after 60 minutes. From the checkout, run the following to start a new session after stopping an existing one.

```sh
launchctl submit -l co.handos.trial -o "$PWD/data/trial/output.log" -e "$PWD/data/trial/tunnel.log" -- /bin/zsh "$PWD/trial/start.sh"
grep "free.pinggy.net" data/trial/output.log | tail -1
cat data/trial/invite
```

Wait for the new link in the log. Share the invitation privately. Anyone with the code can register. To rotate it, stop the service and run `openssl rand -hex 10 > data/trial/invite` before restarting. Existing accounts remain in data/trial/trial.sqlite. Sessions last 24 hours. The temporary hostname changes on restart.

Stop sharing with `launchctl remove co.handos.trial`. The launcher requests four hours of idle sleep prevention. Keep the Mac online with the lid open. The session ends after one hour.

### Interactive Cloudflare workspace

The Cloudflare frontend is in `cloud/ui`. Install the root dependencies first for React, Lucide and Leaflet. In `cloud`, the npm lifecycle scripts bundle the browser client and US ZIP lookup before development, tests and deployment. Run `node prepare.mjs` after browser source changes while the local server is running. Use `npm exec playwright install webkit` and `node browser-test.mjs` for the local WebKit workflow. Setting TRIAL_CODE on that browser test explicitly targets the hosted trial and creates a synthetic account.

The hosted Worker searches OpenStreetMap through public Overpass services. Its nationwide preview pages through six featured markets at a time. Local searches cover the area around a city or ZIP center, not administrative boundaries. The registry tab searches Colorado good-standing records and New York active entities by name through official state open data APIs. Source listings may be incomplete. Legacy sample leads remain labeled. Only test campaigns are simulated. ZIP data comes from zipcodes (see cloud/ZIP-LICENSE.txt). Map tiles are provided by OpenStreetMap contributors. Saved searches, campaign settings, A/B enrollment and events are scoped to the signed-in account. The simulated clock advances across the entire account. The original local Node preview does not include these Cloudflare workspace features.
