# gnocchi

gnocchi is the dashboard of [cooker](https://github.com/prep-cook/cooker), an AI gateway. It uses React 19 and the Astryx design system and calls cooker's management API under `/admin/v0`. The pages show the name cooker.

Product rules are in [PRODUCT.md](PRODUCT.md), the visual system in [DESIGN.md](DESIGN.md), code rules in [CONVENTIONS.md](CONVENTIONS.md) and the gates in [REQUIREMENTS.md](REQUIREMENTS.md).

## Run it

Use Node 24, as CI does; the minimum is Node 22.15.

Against the mock server, which needs nothing else:

```sh
npm ci
node tools/mock/server.mjs --port 8317 --accounts 1000 --key mock
npm run dev        # in a second terminal
```

Open `http://localhost:5173` and sign in with the key `mock`. `--scenario cases` in place of `--accounts` serves 40 accounts and eight provider key groups that cover every state and do not change; `--no-key-usage` fails the provider key usage read, so what the key groups do is unknown.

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
| `legacy-routes.json` | the keyless routes, which `openapi.json` does not describe |

`npm run contract -- <path to a cooker checkout>` refreshes all of them. It reads the routes from cooker's router source and writes nothing if it meets a construct it cannot follow, or if the files it reads have uncommitted changes. Run `npm run generate:api` afterwards.

`npm run check:api` exits 1 when the registry (`src/lib/api/routes.ts`) names a route the server lacks, or when a server route has neither a registry entry nor a line with a reason in `tools/api-allowlist.json`. It exits 2 when it cannot read its inputs.

## Structure

The table describes the React dashboard source.

| Path | Role |
| --- | --- |
| `src/main.tsx` | Entry point. When the page starts in Chinese, it loads Astryx's Chinese strings first, then renders `App`. |
| `src/app/` | Providers, sign-in, the shell (`AppShell` and the side nav), the page frame `PageFrame.tsx`, the route table `routes.ts` with hash routing and one lazy chunk per page, the page error boundary, and the theme and language switches. |
| `src/features/<page>/` | One directory per screen: the page, its query hooks in `queries.ts`, and tests. |
| `src/components/` | Parts used by two or more screens, such as the status lamp, the code editor and the chart wrappers. |
| `src/lib/api/` | One module per Management API area and one typed function per route; `routes.ts` is the registry that `check:api` compares with `contract/`. |
| `src/lib/` | The i18n runtime (`i18n.ts`), `notify()`, the session (sign-in, sign-in help) and pure domain logic with tests. |
| `src/i18n/` | Message catalogs, one per area: English in `<area>.ts`, shipped with the app; translations in `zh-CN/` and `zh-TW/`, each locale loaded on demand as one chunk through its `index.ts`. |
| `src/themes/layers.css` | The cascade layer order, imported first: reset, Astryx components, the project's StyleX (`app`), theme. |
| `src/themes/site/` | The one theme in three palettes: `siteNeutralTheme.ts` (Astryx neutral colours, the default, built to `site-neutral.*`), `siteTheme.ts` (Rosé Pine Moon, built to `site.*`) and `siteMainTheme.ts` (Rosé Pine, built to `site-main.*`). The last two load on demand. All three are sources that extend `@astryxdesign/theme-neutral` with tokens only (fonts, icons and components are neutral's), and are rebuilt with `astryx theme build`. |

## Honest states

Every read renders loading, empty, error, not available, or data. The dashboard reads the server build from response headers: cooker sends `X-Ck-Version: cooker-<version>`, `X-Ck-Commit` and `X-Ck-Build-Date`.

The dashboard is delivered with its server, so it does not probe for routes. A route that does not exist answers with an empty 404, `unknown_route` under `/admin`, or 501 or 405. An action that gets this answer renders disabled from then on and is named in one line; a read the server lacks shows "Not available on this server" with the route and status code. A refused request is shown in the page's language when `src/lib/serverErrors.ts` knows its code, and with the server's message otherwise. While the server's usage events or file log are off, the live view and Logs say so and link to the setting.

Traffic comes from `recent_requests` in `GET /admin/v0/credentials` and `GET /admin/v0/usage/upstream-keys` (twenty 10-minute buckets, reported by the server). The live usage view reads `POST /admin/v0/usage/queue/drain`, which removes records for other consumers. It is opt-in, asks first, and keeps events in the tab only.

## Endpoints

Every screen also uses `GET /admin/v0/config/effective` and `GET /admin/v0/credentials`. Every configuration write is a `POST /admin/v0/config/apply` under the global revision that `GET /admin/v0/config/revisions` names.

| Screen | Endpoints |
| --- | --- |
| Overview | `GET /admin/v0/credentials` every 10 s while visible |
| Accounts | `GET /admin/v0/credentials` every 10 s while visible; `POST /admin/v0/credentials` (upload); under `/admin/v0/credentials/{id}`: `PATCH`, `DELETE`, `GET /models`, `GET /download`, `POST /refresh`, `POST /cooldown/reset`. Quota checks run by button only, one at a time and at most once per account every 2 minutes: `POST /admin/v0/probes` (Claude, Codex, Kimi usage). Batch actions send one request per account, or per file for refresh and delete. Edits, deletes and replacing uploads name the `document_hash` the page showed; a `412` writes nothing. |
| Connect | `POST /admin/v0/sign-ins`; `GET /admin/v0/sign-ins/{id}` every 2 s while waiting; `POST /admin/v0/sign-ins/{id}/callback`; `DELETE /admin/v0/sign-ins/{id}`; `POST /admin/v0/credentials/imports` |
| Providers | `GET /admin/v0/usage/upstream-keys`; `GET /admin/v0/config/export` when the user reveals a key |
| Client keys | `GET /admin/v0/config/resources/client-key`; `GET /admin/v0/config/export` when the user reveals a key |
| Models | `GET /admin/v0/models/definitions?channel=<channel>`, also with the name of each other provider that has an account; `GET /admin/v0/credentials` and `GET /admin/v0/usage/upstream-keys` every 10 s while visible |
| Payload rules | The shared configuration routes only |
| Usage | `GET /admin/v0/usage/upstream-keys`; opt-in `POST /admin/v0/usage/queue/drain?count=500` |
| Logs | `GET /admin/v0/logs` (marker, every 3 s); `DELETE /admin/v0/logs`; `GET /admin/v0/logs/errors`; `GET /admin/v0/logs/errors/<name>`; `GET /admin/v0/logs/requests/<id>` |
| Configuration | The shared configuration routes only |
| System | `GET /admin/v0/server/latest-version` on request |

Each operation in an apply request carries the value (`expect`) or revision (`if_rev`) that the page showed. If the server answers `412`, the value changed after the page showed it; the dashboard writes nothing and reports the change.

## Verification scripts

Use these scripts only with disposable servers and fake credentials; they edit configuration and credential files. The fixture requires management key `orb-dashboard-test-only`, a disabled fake Claude credential with email `operator@example.invalid`, a fake Claude credential `claude-research.json` whose access token is `fake-access-not-real` (for `api-call-check.mjs`), routing strategy `round-robin`, and an empty `requests.payload.default`. A server that signs in or sends for these checks runs inside `scripts/isolated.sh`.

- `node scripts/browser-check-rust.mjs [url] [capture-dir]` drives the dashboard with agent-browser against a cooker binary (or CLIProxyAPI). It checks nine screens in both themes, unsupported actions disabled on cooker, a payload rule written and removed, a YAML diff discarded, the 390 px layout, and no key in storage.
- `node scripts/fake-logins.mjs [port]` serves fake provider login endpoints (Claude, Codex, Kimi, Meta token, profile, device-code and key-mint routes) and a Claude usage endpoint that echoes its `Authorization` header. Use fake tokens and `@example.invalid` emails only.
- `CHROME_PATH=... node scripts/oauth-check.mjs <url> --mode fake` drives Claude, Codex and Devin sign-in through a pasted callback URL, and Kimi, Meta and xAI through the device code, against a server built to send its provider logins to `scripts/fake-logins.mjs`; the released binary cannot. It checks that each new credential appears and that a provider the server lacks gets an honest message. `--mode dead` runs against the shipped binary with a dead `requests.proxy-url` and checks that a pasted callback ends in an honest failure.
- The same script's `--mode stub` uses fake management responses to check relative login URLs, absolute HTTP(S) links, Copy link, guide navigation, cancellation, unsafe-scheme rejection, and a sign-in the server forgot while the tab was hidden (Go and servers before 0.4.2 keep a finished sign-in for a minute). It checks that the status is read as soon as the tab is visible again; that only one new credential name of exactly that built-in provider, between two successful reads, counts as connected; and that a rewritten file or a `kimi` credential for a `kimi-ai` sign-in gives "Result unavailable", and that a failed account read offers Retry and decides nothing. It also checks that a status reply delayed past a cancel and a new start leaves the new sign-in alone. Run it against both `/management.html` and a prefixed path such as `/proxy/team/management.html`; it makes no provider calls.
- `node scripts/api-call-check.mjs <base> [<base> ...]` sends the Accounts screen's `POST /admin/v0/probes` to the fake usage endpoint through each server. It checks `$TOKEN$` substitution and that the quota parser reads the windows, and compares the response shape between servers.
- `CHROME_PATH=... node scripts/quota-check.mjs [dashboard-url] [capture-dir]` drives Accounts with fake management responses (Playwright, like `oauth-check.mjs`). It checks that failed checks retain live or passive limits and their age, that Claude 403 advice explains setup-token permissions, that a successful retry clears errors, that a second check within 2 minutes sends nothing, that the panel's Check quota re-enables by itself after its 2 minutes, that a batch status change or delete changes every account or none and keeps the selection when refused, and that a batch refresh goes on past a failure and names what failed. It makes no provider calls.
- `CHROME_PATH=... node scripts/first-run-check.mjs <url> mock [capture-dir]` walks first-run setup against `tools/mock/server.mjs --accounts 0` through `vite preview`. It waits for the client key input to retain focus across two consecutive animation frames before typing and submitting with Enter, then checks tool setup and the completed overview in both themes at desktop and phone widths.
- `CHROME_PATH=... node scripts/flows-check.mjs` checks, on the built `dist` and `tools/mock/server.mjs`, both of which it starts, that a few failed requests leave provider keys in service, that the alias form offers only providers with a signed-in account, keyboard choice in the model field and the command palette, the first-run test step, the request log description, the usage chart's times without account files, that Usage names a failing source and lists it first, that it names why the provider keys' traffic did not load, also when an earlier answer lacked the route, that its Retry reads again, that a slow usage read holds up neither a linked key group nor the list of them for more than 2 s, that a conflict notice goes away after a save, the disabled account's panel, that Accounts draws under 100 rows of 1000 accounts and reaches the last group, that a focused account keeps focus when a poll regroups the ones around it, that a window the server does not report has no quota bar, what Overview shows of provider keys when the usage or the account read fails (also during an unfinished first run), that a held account stays listed under a search while Overview counts it by its new state, that a key group without a usage report is unknown on Overview and Provider keys, that a focused key group keeps its place and focus when a poll changes its state, that a running quota check outlives a selection, that enabling one account shows busy on its own row only, and, in `scripts/flows-models.mjs`, that a model no account or key can serve is listed first with its reason, that slow reads hold the models up for 2 s at most, that a model no key lists and one of a provider that is not connected have groups of their own (`--scenario cases`), and which columns the list keeps. The flows at a phone's width are in `scripts/flows-phone.mjs`: the header's menu, an uncut title at 320 px, a Chinese title on one line beside the short label of the primary action, the place and width of the settings fields, and one place for the Connect and Use dialogs.
- `CHROME_PATH=... node scripts/cross-site-check.mjs <base-url> <key>` checks in a real browser that management refuses another web site and an unlisted host name without banning loopback, and that `management.allowed-hosts` opens it to both. It changes that setting and empties it at the end.
- The checks that sign in or send through a real server (`oauth-check.mjs` fake and dead modes, `first-run-check.mjs`, `api-call-check.mjs`, `cross-site-check.mjs`) refuse to start unless the server's credential store has a real path, symlinks resolved, strictly inside the system temp dir's real path. The credential store is the `auth_dir` that `GET /admin/v0/credential-sources` reports (the `<db>.credentials` directory beside its database). `scripts/private-credential-store.mjs` performs the check and also refuses a path that does not resolve. `npm test` covers it with disposable symlinks. Credentials live only in the server's database, so start the server with `--db` or `CK_DB` under a temp dir, and set `HOME` to a temp dir as well; `isolated.sh` isolates the network, not the filesystem. `first-run-check.mjs` alone runs against `tools/mock/server.mjs --accounts 0` and skips the check for it (the mock answers `X-Ck-Version: cooker-mock` and keeps accounts in memory).
- `node scripts/verify-backend.mjs` is the API-level verifier for a disposable backend at `http://127.0.0.1:8317` whose database is under `/tmp/cooker-backend/`, with `observability.logs.logging-to-file` on, no `requests.proxy-url`, and a `/data` the server can write (request observations).

## Security

Sign-in sends the management key once, to `POST /admin/v0/session`. The server answers with an `HttpOnly; SameSite=Strict` session cookie that every later request carries (`credentials: "same-origin"`, no key header) together with `X-Ck-Dashboard: 1`. The server refuses a cookie request without that header, which an image, form, link or other origin cannot send; `curl` with the cookie no longer works, and command-line clients send the key. No copy of the key stays in memory or storage. The session lasts 7 days, or 30 when "Remember on this device" is ticked; a reload resumes it through `GET /admin/v0/session`. Sign-out revokes it on the server and, once the server has confirmed, tells the other tabs over `BroadcastChannel` (`src/lib/keyStore.ts`); those tabs return to the sign-in page without a request of their own. When the server does not confirm, the tab says so and stays signed in. Otherwise the dashboard stores only the theme mode, the palette and the language (`src/app/preferences.ts`), plus the first-run card's flags (`src/lib/firstRun.ts`). Downloaded credential files and configuration previews contain secrets; treat them accordingly. Do not use the dashboard over plain HTTP across a network.

## Fonts

The neutral theme's own fonts: Figtree (body and headings, SIL Open Font License 1.1) and the system monospace stack, as `@astryxdesign/theme-neutral` (MIT) sets them. The theme package bundles no font files, and its `fonts.css` loads Figtree from Google Fonts at run time. `src/themes/site/index.ts` imports the same weights (400 to 700) from `@fontsource/figtree` (OFL 1.1) instead, so the dashboard makes no third-party request. CJK text uses the system fonts.

## Colours

Rosé Pine palette (MIT, https://github.com/rose-pine/palette); the values are unmodified in `src/themes/site/rosePine.ts`.
