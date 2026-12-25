# REQUIREMENTS.md: numbers, gates and exceptions

This file decides the commands, numbers, gates and exceptions. Rules live in `AGENTS.md`.

## Commands

| Tier | Command | Runs |
| --- | --- | --- |
| Merge gate | `npm ci`; `npm run check`; `npm run package` twice, comparing the two archives | `.github/workflows/ci.yml`, on pull requests and `master` |
| Release | `git push origin v<version>` | `.github/workflows/release.yml`: the merge gate, a GitHub prerelease (alpha versions only) with the archive and its sha256, and an attestation |

Before every release, run the performance harness (`tools/perf/README.md`) and compare its measurements with the baseline below. It is a measurement, not a gate: exit 0 shows that it completed, not that the performance is acceptable.

## Numbers

| Item | Limit | Baseline (date, host, load) | Enforced by |
| --- | --- | --- | --- |
| Merge gate `npm run check`, wall time | 90 s | 5.8 s (2026-11-08, shell and System page) | `tools/check-all.mjs` fails over 90 s |
| Browser end-to-end checks, wall time | 60 s each, 5 min total; before merge, not per commit | 64 s for nine browser and API runs side by side, longest 49.9 s (2026-12-24, build host, load 15 to 19) | review of the run log |
| Frontend entry chunk, gzip | Initial JS 360000 B; initial CSS 55000 B; largest lazy chunk 120000 B (`tools/size-budget.json`) | 333632 B, 47776 B, 105870 B (2026-11-09) | `tools/size.mjs` |
| Frontend total JS + CSS, gzip | Report only | JS 946229 B, CSS 55811 B (2026-11-09) | `tools/size.mjs` |
| Accounts, 1000 accounts: load to all rows painted | ≤ baseline | 586 ms from sign-in; median of 3 runs of `tools/perf/run.mjs --accounts 1000 --minutes 5` (cooker ae2340c8, 2026-12-24, 76-thread Xeon Gold 6138, headless Chrome 155.0.8059.39, load at start 21.3, 10.5, 11.5) | before-release comparison |
| One 10 s poll on Accounts, main thread | ≤ baseline | 144.5 ms net of idle, 157.8 ms gross (same runs) | before-release comparison |
| JS heap after 5 min of polling | ≤ baseline | 23.0 MB after forced collection, 15.9 MB after load (same runs) | before-release comparison |
| Idle CPU on Accounts | ≤ baseline | 1.95% of one core over 60 s with its polls, 0.91% between polls (same runs) | before-release comparison |
| Select all, main thread | ≤ baseline | 97.7 ms including the click (same runs) | before-release comparison |
| Type scale (size / line height, px) | No limit set | h1 26/36 600; h2 22/32 600; h3 18/28 600; h4 15/24 600; body 15/24 400; label 15/24 500; code 15/24; supporting 13/20; metric 31/44 600 (2026-12-24, Chromium 160.0.8195.19) | `DESIGN.md`; `tools/check-ui.mjs` |
| Spacing (px) | No limit set | between sections 24; between cards 16; card inset 20; label to field 4 (2026-12-24, Chromium 160.0.8195.19) | `DESIGN.md` |
| Supported widths | Phone 390x844 and laptop 1440x900, no horizontal scroll | met (`npm run measure`, 2026-12-24, Chrome 155.0.8059.39) | `tools/measure/run.mjs` |
| Contrast, project targets | Body ≥ 10:1; secondary and status text ≥ 5:1 (`DESIGN.md`) | Moon dark: body 11.86, lowest 3.94; Main dark: body 13.39, lowest 3.16; Dawn light: body 8.69, lowest 2.86 (browser, 1440 px, en) | browser measurement, by hand |
| Contrast, WCAG AA | Normal text 4.5:1; large text, UI components and focus indicators 3:1 | Exceptions | browser measurement, by hand |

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
| Upstream error detail (provider status, message, OAuth failure reason) is shown in the dashboard | Allowed by the Security rule: operators of the upstream connection see that detail; the dashboard's user is the proxy's operator |
| The sign-in form holds one raw `<input hidden>` carrying the host as the username | A password manager files a single-field sign-in under a username; Chromium's guidance for such forms is a hidden username field, and Astryx's `VisuallyHidden` is a span that must not wrap a control |
| Live usage is opt-in and kept in the tab | Reading the usage queue removes its records for other consumers |
| A config write rereads and compares first, and refuses when the server copy changed | Two operators, or the file edited by hand, must not overwrite each other |
| Quota checks run only on request, one at a time, at most once per account every 2 minutes | Each check is a real provider request |
| Batch actions on accounts that share one file act on the whole file, and the dialog says so | The server deletes and toggles by file |
| Polling pauses while the tab is hidden | No load for a dashboard nobody looks at |
| Provider brand marks are drawn from vendored path data in `src/components/ProviderIcon.tsx`, the one file `check:ui` lets hold `<svg>` | lucide has no brand marks; the monochrome files of `@lobehub/icons-static-svg` 1.102.0 (MIT) are copied into `providerMarks.ts`, not installed, and take the text colour, so both themes follow without colour values |

Contrast below the limits (official Rosé Pine colours). The optional Rosé Pine palettes (Main,
Moon, Dawn) may fall below WCAG AA: the official values are used unmodified and the published
colours take priority over the limits for these pairs (an owner, 2026-11-13:
「主題的話是例外的」). The default Neutral palette must meet AA.
"Browser" rows were measured on the rendered sign-in and System pages, menu open, info and
error banners, at 1440 px in English; "palette" rows are pairs the theme maps but no measured page
draws yet, computed from the palette values. Dawn rows apply to both palettes.

| Mode | Foreground on background | Ratio | Limit | Measured | Where |
| --- | --- | --- | --- | --- | --- |
| Moon dark | text on overlay | 8.82 | 10:1 | browser | Menu items |
| Moon dark | text on highlight med | 7.41 | 10:1 | browser | Selected nav row, neutral badge, Kbd, "Go to page" button |
| Moon dark | text on overlay under the hover layer | 7.65 | 10:1 | browser | Hovered or open menu row |
| Moon dark | pine on surface | 3.94 | 5:1 | browser | Sign-in status line |
| Moon dark | love on overlay | 4.00 | 5:1 | browser | Error banner, field error, destructive button label, error level on Logs |
| Moon dark | subtle on surface | 4.46 | 5:1 | browser | Secondary text on cards, side nav, content area |
| Moon dark | subtle on base | 4.86 | 5:1 | browser | Secondary text on the page and side nav |
| Main dark | pine on surface | 3.16 | 5:1 | browser | Sign-in status line |
| Main dark | text on highlight med | 7.93 | 10:1 | browser | Selected nav row, neutral badge, Kbd, "Go to page" button |
| Dawn light | text on base | 8.69 | 10:1 | browser | Body text on the page and side nav |
| Dawn light | text on surface | 9.14 | 10:1 | browser | Body text on cards and the content area |
| Dawn light | text on overlay | 7.92 | 10:1 | browser | Menu items |
| Dawn light | text on highlight med | 6.86 | 10:1 | browser | Selected nav row, neutral badge, Kbd, "Go to page" button |
| Dawn light | text on overlay under the hover layer | 7.31 | 10:1 | browser | Hovered or open menu row |
| Dawn light | base on text | 8.69 | 10:1 | browser | Primary button label |
| Dawn light | foam on overlay | 2.86 | 5:1 | browser | Info banner |
| Dawn light | love on overlay | 3.50 | 5:1 | browser | Error banner, field error, destructive button label, error level on Logs |
| Dawn light | gold on overlay | 1.87 | 5:1 | browser | Warning level on Logs |
| Dawn light | iris on surface | 3.65 | 5:1 | browser | Skip link |
| Dawn light | subtle on base | 4.02 | 5:1 | browser | Secondary text on the page and side nav |
| Dawn light | subtle on surface | 4.23 | 5:1 | browser | Secondary text on cards and the content area |
| Moon dark | subtle on overlay | 3.61 | 5:1 | palette | Secondary text in menus and popovers |
| Main dark | subtle on overlay | 4.71 | 5:1 | palette | Secondary text in menus and popovers |
| Dawn light | subtle on overlay | 3.67 | 5:1 | palette | Secondary text in menus and popovers |
| Moon dark | muted on base / surface / overlay | 3.03 / 2.79 / 2.25 | 5:1 | palette | Tertiary and placeholder text (disabled text is exempt) |
| Main dark | muted on base / surface / overlay | 3.42 / 3.20 / 2.94 | 5:1 | palette | Tertiary and placeholder text (disabled text is exempt) |
| Dawn light | muted on base / surface / overlay | 2.73 / 2.87 / 2.48 | 5:1 | palette | Tertiary and placeholder text (disabled text is exempt) |
| Moon dark | pine on base / overlay | 4.29 / 3.19 | 5:1 | palette | Ready text |
| Main dark | pine on base / overlay | 3.38 / 2.91 | 5:1 | palette | Ready text |
| Moon dark | love on surface | 4.94 | 5:1 | palette | Failing text |
| Dawn light | love on base / surface | 3.84 / 4.04 | 5:1 | palette | Failing text |
| Dawn light | gold on base / surface / overlay | 2.05 / 2.16 / 1.87 | 5:1 | palette | Cooling text, warning banner |
| Dawn light | foam on base / surface | 3.14 / 3.30 | 5:1 | palette | Info text |
| Dawn light | iris on base / overlay | 3.47 / 3.16 | 5:1 | palette | Links |

Neutral, the default palette, computed from the built `site-neutral.css` values:
body 18.59 light (on #f1f1f1) and 15.13 dark (on #262626), secondary 8.23 and 5.65, warning text
10.27 and 8.65, the warning badge 7.70 and 6.46, bar fills 3.15 (#919191 on white) and 3.85
(#777777 on #1b1b1b), chart volume 4.70 (#0171E3 on white) and 3.67 (on #1b1b1b), all against the
3:1 non-text limit. Two of neutral's own status colours on the light page pass WCAG AA and miss
only the 5:1 project target, so neither is an exception to the AA rule:

| Mode | Foreground on background | Ratio | Limit | Measured | Where |
| --- | --- | --- | --- | --- | --- |
| Neutral light | success text #2f7d33 on page #f1f1f1 | 4.53 | 5:1 | palette | Ready text on the page (5.12 on white surfaces) |
| Neutral light | info text #0067ce on page #f1f1f1 | 4.85 | 5:1 | palette | Info text on the page |

## Not yet enforced

| Rule | Current state | Plan |
| --- | --- | --- |
| Contrast is measured automatically | Measured by hand | Decide whether a check earns its cost |
| API errors map to notification levels | Tested through the clear-logs write only | Review the other write actions' handling |
| Commit and pull request title grammar | Review | Add a title check if review misses it |
