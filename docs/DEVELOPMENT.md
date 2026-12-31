# Development

gnocchi uses React 19 and the Astryx design system and calls cooker's management API under `/admin/v0`. Product rules are in [PRODUCT.md](../PRODUCT.md), the visual system in [DESIGN.md](../DESIGN.md), code rules in [CONVENTIONS.md](../CONVENTIONS.md) and the gates in [REQUIREMENTS.md](../REQUIREMENTS.md).

## Run it

Use Node 24, as CI does; the minimum is Node 22.15.

Against the mock server, which needs nothing else:

```sh
npm ci
node tools/mock/server.mjs --port 8317 --accounts 1000 --key mock
npm run dev        # in a second terminal
```

Open `http://localhost:5173` and sign in with the key `mock`. `--scenario cases` in place of `--accounts` serves 42 accounts and eight provider key groups that cover every state and do not change; `--no-key-usage` fails the provider key usage read, so what the key groups do is unknown. With `--scenario cases` a quota check of a Codex account answers with the credits and usage resets of `tools/mock/codexCredits.mjs`, and an account test with the cases of `tools/mock/accountTest.mjs`. A Copilot sign-in counts as approved after five seconds and stores its account; every other sign-in keeps waiting. Passkeys work in the mock at the first address with a host name that it is opened at, such as `http://localhost:5173`, and not at an IP address; `--no-passkeys` turns them off.

`npm run build:demo` writes `dist-demo/`, the dashboard as a static site with made-up data: the mock server with `--scenario cases` runs inside the page, and nothing is sent to a management API. Any static file host can serve the folder, also under a sub-path. The demo opens signed in; after signing out, the key is `mock`. A reload discards every change.

Against a cooker server, `npm run dev` proxies `/admin`, `/v1` and `/healthz` to `http://127.0.0.1:8317`; set `CK_BACKEND` for another address and sign in with that server's management key:

```sh
CK_BACKEND=http://127.0.0.1:8317 npm run dev
```

## Commands

```sh
npm run check      # every gate, including the tests and the build
npm test           # src/ unit tests, credential-store checks and mock server contract tests
npm run build      # vite build into dist/, with licenses.json and manifest.json
npm run package    # build, then packages/gnocchi-<version>.tar.gz and its sha256
npm run measure    # rendered layout limits, in Chrome against the mock
npm run contract -- <path to a cooker checkout>   # refresh contract/
```

## How cooker ships it

cooker serves the dashboard from its own binary, at `/management.html`. It takes the built files from a release of this repository: download `gnocchi-<version>.tar.gz`, compare its sha256 with the one cooker records, and unpack it into the directory the binary embeds.

The archive holds the built files at its root, so unpack it into an empty directory. `manifest.json` lists the sha256 of every other file and the server contract the build was made against. `licenses.json` holds the license of every bundled package.

To release, set `version` in `package.json` and `package-lock.json`, then push the tag `v<version>`. Only alpha versions such as `0.1.0-alpha.1` are published for now, each as a prerelease. The release workflow runs the gates, publishes the archive with its sha256 and attests it. `gh attestation verify gnocchi-<version>.tar.gz --repo prep-cook/gnocchi` checks the attestation.

## The server contract

`contract/` holds what comes from the server:

| File | Holds |
| --- | --- |
| `openapi.json`, `examples.json` | cooker's description of `/admin/v0` and its examples |
| `cooker.json` | the cooker commit and API version the files were taken from |
| `public-routes.json` | the `GET` routes that need no management key, which `openapi.json` does not describe |

`npm run contract -- <path to a cooker checkout>` refreshes all of them. It reads the public routes from cooker's `crates/ck-server/src/routes.rs` and writes nothing if it finds none there, or if the files it reads have uncommitted changes. Run `npm run generate:api` afterwards.

`GET /admin/v0/model-prices` is not in `contract/` yet, so its route and types are written by hand in `src/lib/api/modelPrices.ts`. Once the contract holds it, the route moves to the registry and the types come from the generated file.

`npm run check:api` exits 1 when the registry (`src/lib/api/routes.ts`) names a route the server lacks, or when a server route has neither a registry entry nor a line with a reason in `tools/api-allowlist.json`. It exits 2 when it cannot read its inputs.

## Structure

| Path | Role |
| --- | --- |
| `src/main.tsx` | Entry point. When the page starts in Chinese, it loads Astryx's Chinese strings first, then renders `App`. |
| `src/app/` | Providers, sign-in, the shell (`AppShell` and the side nav), the page frame `PageFrame.tsx`, the route table `routes.ts` with hash routing and one lazy chunk per page, the page error boundary, and the theme and language switches. |
| `src/features/<page>/` | One directory per screen: the page, its query hooks in `queries.ts`, and tests. |
| `src/components/` | Parts used by two or more screens, such as the state icon with its words, the code editor and the charts. |
| `src/lib/api/` | One module per Management API area and one typed function per route; `routes.ts` is the registry that `check:api` compares with `contract/`. |
| `src/lib/` | The i18n runtime (`i18n.ts`), `notify()`, the session (sign-in, sign-in help) and pure domain logic with tests. |
| `src/i18n/` | Message catalogs, one per area: English in `<area>.ts`, shipped with the app; translations in `zh-CN/` and `zh-TW/`, each locale loaded on demand as one chunk through its `index.ts`. |
| `src/themes/layers.css` | The cascade layer order, imported first: reset, Astryx components, the project's StyleX (`app`), theme. |
| `src/themes/site/` | The one theme: `siteTheme.ts` holds the palette and sets tokens only (the icons are `@astryxdesign/theme-neutral`'s). After an edit, `npx astryx theme build src/themes/site/siteTheme.ts` rebuilds `site.*`. |

## Honest states

Every read renders loading, empty, error, not available, or data. The dashboard reads the server build from response headers: cooker sends `X-Ck-Version: cooker-<version>`, `X-Ck-Commit` and `X-Ck-Build-Date`.

The dashboard is delivered with its server, so it does not probe for routes. A route that does not exist answers with an empty 404, `unknown_route` under `/admin`, or 501 or 405. An action that gets this answer renders disabled from then on; a read the server lacks shows "Not available on this server" with the route and status code. A refused request is shown in the page's language when `src/lib/serverErrors.ts` knows its code, and with the server's message otherwise. While the server's usage events or file log are off, the live view and Logs say so and link to the setting.

Traffic comes from `recent_requests` in `GET /admin/v0/credentials` and `GET /admin/v0/usage/upstream-keys` (twenty 10-minute buckets, each with its start in UTC; the charts show the browser's time). The live requests read `POST /admin/v0/usage/queue/drain`, which removes records for other consumers. They start only on a press. The tab holds them in memory, also while another page is open. It drops those over an hour old when the next batch arrives or the page is opened again, and all of them at sign-out.

## Endpoints

Every screen also uses `GET /admin/v0/config/effective` and `GET /admin/v0/credentials`. Every configuration write is a `POST /admin/v0/config/apply` under the global revision that `GET /admin/v0/config/revisions` names.

| Screen | Endpoints |
| --- | --- |
| Overview, Needs handling | `GET /admin/v0/credentials` and `GET /admin/v0/usage/upstream-keys` every 10 s while visible |
| Accounts | `GET /admin/v0/credentials` every 10 s while visible; `POST /admin/v0/credentials` (upload); under `/admin/v0/credentials/{id}`: `PATCH`, `DELETE`, `GET /download`, `POST /refresh`, `POST /cooldown/reset`. The open account's own settings are read with `GET` of the account itself. The models of an account and its test read `GET /models` each time their dialog opens. A press on Test sends `POST /test`, one real request to the provider, and the account list is read again after it. Quota checks run by button only, one at a time and at most once per account every 2 minutes: `POST /admin/v0/probes`, one after another: Claude's usage, profile (the plan) and usage resets; Codex's usage, subscription and, where there are some, usage resets; Antigravity's account (the plan) and quota summary, the latter from a second host where the first leaves out the Gemini models; Kimi's usage; xAI's two billing reads, then for the plan its settings and, where they name none, its user. Only a refused usage or Antigravity request fails a check, and for xAI only a refusal of both billing reads. Through the same route a press uses a usage reset or changes a Codex account's credit setting, and the reset dialog reads the resets each time it opens to offer them. After a reset the cooldown is reset and the quota checked again without the 2 minutes' wait. Batch actions send one request per account, or per file for renewing tokens and deleting. Edits, deletes and replacing uploads name the `document_hash` the page showed; a `412` writes nothing. Key groups selected with them are switched or deleted by one `POST /admin/v0/config/apply`. |
| Connect | `POST /admin/v0/sign-ins`; `GET /admin/v0/sign-ins/{id}` every 2 s while waiting; `POST /admin/v0/sign-ins/{id}/callback`; `DELETE /admin/v0/sign-ins/{id}`; `POST /admin/v0/credentials/imports` |
| Providers | `GET /admin/v0/usage/upstream-keys`; `POST /admin/v0/usage/upstream-keys/{provider}/{auth_index}/cooldown/reset`; while a key group is added or edited, the reads of Models, for the model names it suggests and, when it is edited, its prices |
| Client keys | `GET /admin/v0/config/resources/client-key`; `GET /admin/v0/config/export` when the user reveals a key; while a key is added or edited, the reads of Models, for the model names it suggests |
| Models | `GET /admin/v0/models/definitions?channel=<channel>`, also with the name of each other provider that has an account; `GET /admin/v0/model-prices`; `GET /admin/v0/credentials` and `GET /admin/v0/usage/upstream-keys` every 10 s while visible |
| Payload rules | The shared configuration routes; while a rule is added, the reads of Models, for the model names it suggests |
| Usage | `GET /admin/v0/usage/upstream-keys`; the cost view `GET /admin/v0/usage/costs`, per day and per group, every 60 s while visible, and, grouped by client key, `GET /admin/v0/config/resources/client-key` for the keys' names |
| Logs | Opt-in `POST /admin/v0/usage/queue/drain?count=500`; `GET /admin/v0/logs` (marker, every 3 s); `DELETE /admin/v0/logs`; `GET /admin/v0/logs/errors`; `GET /admin/v0/logs/errors/<name>`; `GET /admin/v0/logs/requests/<id>` |
| Settings | The shared configuration routes; each time the section Logs or a search opens, `GET /admin/v0/model-prices` for the state of the price list, and after its source is saved again every 2 s until the state changes, for 30 s at most; `GET /admin/v0/server/latest-version` on request |

Each operation in an apply request carries the value (`expect`) or revision (`if_rev`) that the page showed. If the server answers `412`, the value changed after the page showed it; the dashboard writes nothing and reports the change.

## Verification scripts

Use these scripts only with disposable servers and fake credentials; they edit configuration and credential files. The fixture requires management key `orb-dashboard-test-only`, a disabled fake Claude credential with email `operator@example.invalid`, a fake Claude credential `claude-research.json` whose access token is `fake-access-not-real` (for `api-call-check.mjs`), routing strategy `round-robin`, and an empty `requests.payload.default`. A server that signs in or sends for these checks runs inside `scripts/isolated.sh`.

- `node scripts/browser-check-rust.mjs [url] [capture-dir]` drives the dashboard with agent-browser against a cooker binary. It checks nine screens in both themes, each credential action offered exactly where the server has its route, a payload rule written and removed, a YAML diff discarded, the 390 px layout, and no key in storage.
- `node scripts/fake-logins.mjs [port]` serves fake provider login endpoints (Claude, Codex, Kimi, Meta token, profile, device-code and key-mint routes) and a Claude usage endpoint that echoes its `Authorization` header. Use fake tokens and `@example.invalid` emails only.
- `CHROME_PATH=... node scripts/oauth-check.mjs <url> --mode fake` drives Claude, Codex and Devin sign-in through a pasted callback URL, and Kimi, Meta and xAI through the device code, against a server built to send its provider logins to `scripts/fake-logins.mjs`; the released binary cannot. It checks that each new credential appears and that a provider the server lacks gets an honest message. `--mode dead` runs against the shipped binary with a dead `requests.proxy-url` and checks that a pasted callback ends in an honest failure.
- The same script's `--mode stub` uses fake management responses to check relative login URLs, absolute HTTP(S) links, Copy link, guide navigation, cancellation, unsafe-scheme rejection, and a sign-in the server forgot while the tab was hidden. It checks that the status is read as soon as the tab is visible again, and that a forgotten sign-in never counts as connected, also with a new account in the list or when the list cannot be read. It also checks that a status reply delayed past a cancel and a new start leaves the new sign-in alone. Run it against both `/management.html` and a prefixed path such as `/proxy/team/management.html`; it makes no provider calls.
- `node scripts/api-call-check.mjs <base> [<base> ...]` sends the Accounts screen's `POST /admin/v0/probes` to the fake usage endpoint through each server. It checks `$TOKEN$` substitution and that the quota parser reads the windows, and compares the response shape between servers.
- `CHROME_PATH=... node scripts/quota-check.mjs [dashboard-url] [capture-dir]` drives Accounts with fake management responses (Playwright, like `oauth-check.mjs`). It checks that failed checks retain live or passive limits and their age, that Claude 403 advice explains setup-token permissions, that a successful retry clears errors, that a second check within 2 minutes sends nothing, that the panel's Check quota re-enables by itself after its 2 minutes, that a batch status change or delete changes every account or none and keeps the selection when refused, and that renewing tokens in a batch goes on past a failure and names what failed. It makes no provider calls.
- `CHROME_PATH=... node scripts/first-run-check.mjs <url> mock [capture-dir]` walks first-run setup against `tools/mock/server.mjs --accounts 0` through `vite preview`. It waits for the client key input to retain focus across two consecutive animation frames before typing and submitting with Enter, then checks tool setup and the completed overview in both themes at desktop and phone widths.
- `CHROME_PATH=... node scripts/flows-check.mjs` uses every page of the built `dist` in a browser, each flow against a mock server of its own, up to six side by side. `scripts/flows-*.mjs` hold the flows by area.
- `CHROME_PATH=... node scripts/cross-site-check.mjs <base-url> <key>` checks in a real browser that management refuses another web site and an unlisted host name without banning loopback, and that `management.allowed-hosts` opens it to both. It changes that setting and empties it at the end.
- The checks that sign in or send through a real server (`oauth-check.mjs` fake and dead modes, `first-run-check.mjs`, `api-call-check.mjs`, `cross-site-check.mjs`) refuse to start unless the server's credential store has a real path, symlinks resolved, strictly inside the system temp dir's real path. The credential store is the `auth_dir` that `GET /admin/v0/credential-sources` reports (the `<db>.credentials` directory beside its database). `scripts/private-credential-store.mjs` performs the check and also refuses a path that does not resolve. `npm test` covers it with disposable symlinks. Credentials live only in the server's database, so start the server with `--db` or `CK_DB` under a temp dir, and set `HOME` to a temp dir as well; `isolated.sh` isolates the network, not the filesystem. `first-run-check.mjs` alone runs against `tools/mock/server.mjs --accounts 0` and skips the check for it (the mock answers `X-Ck-Version: cooker-mock` and keeps accounts in memory).
- `node scripts/verify-backend.mjs` is the API-level verifier for a disposable backend at `http://127.0.0.1:8317` whose database is under `/tmp/cooker-backend/`, with `observability.logs.logging-to-file` on, no `requests.proxy-url`, and a `/data` the server can write (request observations).

## Security

Sign-in sends the management key once, to `POST /admin/v0/session`, or a passkey's answer to `POST /admin/v0/session/passkey/finish`. Only adding and deleting a passkey send the key again, beside the cookie. The server answers a sign-in with an `HttpOnly; SameSite=Strict` session cookie and, in the body, a `dashboard_token`. Every later request carries the cookie (`credentials: "same-origin"`, no key header) and the token in `X-Ck-Dashboard`, and the server refuses the cookie without the token of its session. A browser sends the cookie to every port of a host name but keeps `localStorage` apart for each, so another service on the host that receives the cookie cannot use it; an image, form, link or other origin cannot send the header at all. Command-line clients send the key. The token is kept in `localStorage`, one for each dashboard path (`src/lib/keyStore.ts`), and removed on sign-out, on an ended session and on a 401 `unauthorized`. No copy of the key stays in memory or storage. The session lasts 7 days, or 30 when "Remember on this device" is ticked; a reload or a new tab resumes it through `GET /admin/v0/session`, and a tab that finds no token shows the sign-in page without asking. Sign-out revokes it on the server and, once the server has confirmed, tells the other tabs of the same dashboard path over `BroadcastChannel` (`src/lib/keyStore.ts`); those tabs return to the sign-in page without a request of their own. A tab that stays signed in while another signs in again uses the new token from its next request. When the server does not confirm, the tab says so and stays signed in. Otherwise the dashboard stores only the theme mode and the language (`src/app/preferences.ts`), plus the first-run card's flags (`src/lib/firstRun.ts`). Downloaded credential files and configuration previews contain secrets; treat them accordingly. Do not use the dashboard over plain HTTP across a network.

## Fonts

Figtree (body and headings, SIL Open Font License 1.1) and the system monospace stack. `src/themes/site/index.ts` imports the weights the theme draws (400, 500 and 600) from `@fontsource/figtree`, so the dashboard makes no third-party request. CJK text uses the system fonts.
