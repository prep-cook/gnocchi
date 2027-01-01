# REQUIREMENTS.md: numbers, gates and exceptions

This file decides the commands, numbers, gates and exceptions. Rules live in `AGENTS.md`.

## Commands

| Tier | Command | Runs |
| --- | --- | --- |
| Merge gate | `npm ci`; `npm run check`; `npm run package` twice, comparing the two archives. In two jobs of their own, each after `npm run build`: `node scripts/flows-check.mjs`; `node scripts/real-check.mjs`, through `scripts/isolated.sh`, with the cooker release that `contract/cooker.json` names | `.github/workflows/ci.yml`, on pull requests and `master` |
| Release | `git push origin v<version>` | `.github/workflows/release.yml`: the merge gate, a GitHub prerelease (alpha versions only) with the archive and its sha256, and an attestation |

Before every release, run the performance harness (`tools/perf/README.md`) and compare its measurements with the baseline below. It is a measurement, not a gate: exit 0 shows that it completed, not that the performance is acceptable.

## Numbers

| Item | Limit | Baseline (date, host, load) | Enforced by |
| --- | --- | --- | --- |
| Merge gate `npm run check`, wall time | 90 s | 5.8 s (2026-11-08, shell and System page) | `tools/check-all.mjs` fails over 90 s |
| Browser end-to-end checks, wall time | 60 s each, 5 min total, of it 3 min for the journeys against the released server; before merge, not per commit | 209 flows in 103 s, 42 journeys in 37 to 45 s, each six side by side (2027-01-01, desktop) | `scripts/flows-run.mjs` stops a run at 60 s; the step's `timeout-minutes` for the journeys; review of the run log for the rest |
| Frontend entry chunk, gzip | Initial JS 435000 B; initial CSS 71000 B; largest lazy chunk 120000 B (`tools/size-budget.json`) | 401323 B, 61784 B, 102608 B (2026-12-25) | `tools/size.mjs` |
| Frontend total JS + CSS, gzip | Report only | JS 946229 B, CSS 55811 B (2026-11-09) | `tools/size.mjs` |
| Accounts, 1000 accounts: load to the rows in view painted | ≤ baseline | 586 ms from sign-in; median of 3 runs of `tools/perf/run.mjs --accounts 1000 --minutes 5` (cooker ae2340c8, 2026-12-24, 76-thread Xeon Gold 6138, headless Chrome 155.0.8059.39, load at start 21.3, 10.5, 11.5) | before-release comparison |
| Accounts, 1000 accounts: load to all rows mounted | Report only | 1210 ms from sign-in (2026-12-26, same host and command) | before-release comparison |
| One 10 s poll on Accounts, main thread | ≤ baseline | 144.5 ms net of idle, 157.8 ms gross (same runs) | before-release comparison |
| JS heap after 5 min of polling | 52 MB | 51.2 MB after forced collection, 38.2 MB after load; it stops growing within 5 min (2026-12-26, same host and command; the page lists every account since its redesign) | before-release comparison |
| Idle CPU on Accounts | ≤ baseline | 1.95% of one core over 60 s with its polls, 0.91% between polls (same runs) | before-release comparison |
| Select all, main thread | 140 ms | 111 to 137 ms including the click, in four runs (2026-12-26, same host and command); about half of it is layout that a component library hook forces | before-release comparison |
| Type scale (size / line height, px) | No limit set | h1 24/32 600 (not used: a page's title is drawn as h2); h2 20/28 600; h3 17/24 600; h4 14/20 600; body 14/20 400; label 14/20 500; code 14/20; supporting 12/20; metric 29/36 400 (the library's defaults, Astryx 0.7.35, not measured in a browser) | `DESIGN.md`; `tools/check-ui.mjs` |
| Spacing (px) | No limit set | between sections 24; between cards 16; card inset 20; label to field 4 (2026-12-24, Chromium 160.0.8195.19) | `DESIGN.md` |
| Supported widths | Phone 390x844 and laptop 1440x900, no horizontal scroll | met (`npm run measure`, 2026-12-24, Chrome 155.0.8059.39) | `tools/measure/run.mjs` |
| Contrast, project targets | Body ≥ 10:1; secondary and status text ≥ 5:1 | Body: light 15.15, dark 11.54; secondary: light 6.35, dark 6.86; status: light 4.52, dark 5.03 (lowest on body, surface and raised, computed 2026-12-25) | by hand |
| Contrast, WCAG AA | Normal text 4.5:1; large text, UI components and focus indicators 3:1 | Exceptions, "Contrast" | `src/themes/site/siteTheme.test.ts` for the text pairs and the control outline; the rest by hand |

The bundle limits are ceilings with headroom, not the last measurement, so a pull request that grows the bundle does not edit `tools/size-budget.json`. `npm run check` prints each build's sizes next to the ceilings. Raising a ceiling needs a maintainer's approval.

## Enforcement

| Rule | Gate or review criterion | Command or link |
| --- | --- | --- |
| Every frontend call hits a server route; unused routes have a reason | gate | `npm run check:api` |
| Generated API types match `contract/openapi.json` | gate | `npm run check:types` |
| The same source gives the same package, byte for byte | gate | `.github/workflows/ci.yml` |
| No hardcoded UI text; locales complete; no unused or duplicate keys; no mixed scripts | gate | `npm run check:i18n` |
| No hardcoded colours or sizes; motion only through the motion module | gate | `npm run check:ui` |
| Feature boundaries, `fetch` only in `lib/api`, file/function/complexity limits | gate | `npm run lint` (ratchet in `tools/lint-ratchet.json`) |
| No dead code, unused exports or dependencies | gate | `npm run knip` |
| Astryx used as documented | gate | `npm run check:astryx` |
| Types | gate | `npm run typecheck` |
| Bundle size against the limit | gate | `npm run check:size` |
| Rendered layout limits (`DESIGN.md`, Roles) | measurement | `npm run measure` |
| Performance not worse than baseline | measurement | `tools/perf/run.mjs`, compared before release |
| Intentional designs kept (below) | test per item, plus review | `npm test`; code review |
| Unified components, no reinvention, no half-done modularization | review | code review; `CONVENTIONS.md` |
| No over-engineering, no over-fixing | review | code review |
| Notification levels used for their meaning | review | `DESIGN.md` Notifications |
| Keyboard path and visible focus | review until an end-to-end check covers it | — |
| Code style | gate for formatting; review for the rest | `npm run lint`; `CONVENTIONS.md` |

## Exceptions

Server routes with no dashboard caller are listed with their reason in `tools/api-allowlist.json`;
`check:api` fails on any route that is neither called nor listed.

Intentional designs that look like defects:

| What | Why |
| --- | --- |
| The dashboard token of a session is kept in `localStorage`, which script can read | A cookie goes to every port of its host name and `localStorage` does not, so the server takes the cookie only beside this token; the token opens nothing without the `HttpOnly` cookie |
| Upstream error detail (provider status, message, OAuth failure reason) is shown in the dashboard | Allowed by the Security rule: operators of the upstream connection see that detail; the dashboard's user is the proxy's operator |
| The sign-in form, and the field where the management key is typed again, hold one raw `<input hidden>` carrying the host as the username (`SavedUsername`) | A password manager files a single-field sign-in under a username; Chromium's guidance for such forms is a hidden username field; without it one writes the user name into the text field above; and Astryx's `VisuallyHidden` is a span that must not wrap a control |
| Live usage is opt-in and kept in the tab | Reading the usage queue removes its records for other consumers |
| A config write rereads and compares first, and refuses when the server copy changed | Two operators, or the file edited by hand, must not overwrite each other |
| Quota checks run only on request, one at a time, at most once per account every 2 minutes | Each check is a real provider request |
| Batch actions on accounts that share one file act on the whole file, and the dialog says so | The server deletes and toggles by file |
| Polling pauses while the tab is hidden | No load for a dashboard nobody looks at |
| Provider brand marks are drawn from vendored path data in `src/components/ProviderIcon.tsx`, one of the two files `check:ui` lets hold `<svg>`; the other is `src/app/Brand.tsx`, which draws the logo | lucide has no brand marks; the monochrome files of `@lobehub/icons-static-svg` 1.102.0 (MIT) are copied into `providerMarks.ts`, not installed, and take the text colour, so both themes follow without colour values |

Contrast. The ratios are computed from the roles in `src/themes/site/siteTheme.ts`; none was measured on a rendered page. These pairs miss WCAG AA:

| Mode | Foreground on background | Ratio | Limit | Where |
| --- | --- | --- | --- | --- |
| Light | chart on surface | 2.78 | 3:1 | Request volume in charts; the axis, the tooltip and the text beside a chart carry the numbers |
| Dark | control on raised | 2.92 | 3:1 | Outline of a field in a popover or menu (3.28 on surface) |

These pass AA and miss only the 5:1 project target, all in light mode: error text 4.52 on body and 4.90 on surface, success text 4.81 on body, warning text 4.99 on body, accent text 4.83 on body.

## Not yet enforced

| Rule | Current state | Plan |
| --- | --- | --- |
| Contrast of rendered pages | The palette's text pairs and the control outline are tested; what a page composes is measured by hand | Decide whether a check earns its cost |
| API errors map to notification levels | Tested through the clear-logs write only | Review the other write actions' handling |
| Commit and pull request title grammar | Review | Add a title check if review misses it |
