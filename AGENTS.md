# AGENTS.md: development rules

Every agent planning, writing or reviewing a change follows this file.
gnocchi is the dashboard of [cooker](https://github.com/prep-cook/cooker), an AI gateway. This repository holds the pages; the server and its API are in cooker.

## Rule priority

Within a level, the more specific rule wins, then the newer owner statement.
An owner is an owner of cooker, as cooker's `AGENTS.md` names them.
Record each owner ruling that grants an exception, with its date and quote, in `REQUIREMENTS.md`, "Exceptions".

1. Hard limits: the Secrets rules below; explicit approval from an owner to publish a release (a pushed `v*` tag publishes one); no live-upstream test traffic without approval from an owner; no bypassing signing, review or gates. A flaky-test quarantine needs an owner and a date.
2. An owner's explicit instruction for the current task.
3. Recorded owner rulings. A ruled behaviour is not a finding or a question to reopen.
4. Repository files: `REQUIREMENTS.md` decides numbers, gates and exceptions; this file decides rules.
5. Shared skills, templates and tool defaults.

Weigh competing goals in order: correctness and security of login; integrity of the configuration and credentials the pages write; agreed schedule; smallest change; consistency; polish.
A higher goal permits only the smallest change that meets it. Ask an owner about an unresolved conflict.

## Where the rules live

| File | Holds |
| --- | --- |
| `AGENTS.md` | priority, hard limits, workflow, writing, commits, frontend rules |
| `REQUIREMENTS.md` | numbers, gates, exceptions, enforcement gaps |
| `CONVENTIONS.md` | code boundaries, state, naming, limits |
| `DESIGN.md` | visual roles and values |
| `PRODUCT.md` | operator, scope, non-negotiables |

The Astryx-managed block at the end stays unchanged; project rules live outside its markers.

## Scope

- Supported target: the dashboard in current browsers.
- The release artifact is the archive `npm run package` makes. cooker embeds it.
- Add no features, abstractions or tests merely to satisfy this checklist. "If present" applies only to an existing feature.
- A change that needs new server behaviour starts in cooker. Refresh `contract/` with `npm run contract` afterwards; do not edit its files by hand.

## General (every change)

### Change risk

Classify by what can break, not by file type. Take the higher class when uncertain; no class relaxes a hard limit.

| Class | Examples | Plan | Proof | Review |
| --- | --- | --- | --- | --- |
| Low | copy, docs, styling, test-only changes | commit message | touched-area checks | own diff read and automated checks |
| Medium | feature, API change, refactor | short PR plan | changed-behaviour tests and impact check | one fresh-context diff review |
| High | login, security, config or credential writes, deletion | written plan reviewed before coding | failing regression test, every behaviour hunk ablated, check against a disposable server | independent review by another model family, or an owner |

### Workflow

- Plan scope, impact and verification to the risk class before coding.
- Make a real improvement with the smallest coherent change: no over-engineering, over-fixing or shortcuts.
- Fix where the paths converge, not where the failure first appeared.

### When unsure

- Fix verified defects inside the agreed scope, then report them.
- Leave intentionality and out-of-scope decisions to an owner.
- Check reachability first. Give unreachable states no design.

### Reporting

- Report commands actually run, their results and what remains unverified.
- A check that could not run did not pass. Do not present silence as a clean run.
- Evidence must cover real content: pages showing only an error boundary prove nothing.

### Compatibility

- Until the first normal release, the dashboard keeps no backward compatibility: no redirects from old addresses, no reading of old stored preferences, no support for an older management API, no old page or name beside its replacement. Replace and delete.
- "An old address, setting or server version stops working" is not a review finding before that release.

### Code quality

- Keep logic readable and idiomatic; remove dead code, duplicate code, debug output, temporary files and useless comments.
- Use a newer library or language feature only when it removes code or a known defect; name that benefit in the PR.
- Match existing style unless an owner sets another convention.
- Mark deliberate simplifications with a `ponytail:` comment naming the ceiling and upgrade path.

### Secrets

Keep secrets, tokens, credentials and card numbers out of logs, source and client storage (localStorage, sessionStorage, IndexedDB, and cookies readable by script). The one exception is the dashboard token ("Dashboard sessions").

### Tests (if present)

- Keep tests lean and focused on critical paths.
- A bug fix includes a test that fails without it. If a test cannot cover the change, explain why and give the verification command.
- Demonstrate a new check failing on a planted violation before counting it as a gate.
- Test only against the mock or a disposable server with fake credentials.

### Merging

- Merge after the risk-class review. Read the CI results first and fix a failure the change caused.
- Squash merge.
- A visible UI change waits until an owner has seen screenshots or a preview.

### Documentation

- Update the README in the same change as behaviour.
- A dependency change updates `package-lock.json` in the same PR.

### Writing (docs, comments, reports, PR and issue text)

- Lead with the result, failure, decision or required action. Give each sentence one action, result, reason or constraint; name actor and object and use one term per concept.
- Verify commands, paths, options, versions, defaults and performance claims. Label unverified statements.
- Delete introductions, recaps, repeated conclusions, filler and promotional adjectives. Avoid decorative emoji, walls of bold and em-dash rhythm.
- Comments state contracts or reasons code cannot express: invariants, security boundaries, compatibility constraints or workarounds. Delete restatements.
- Chinese text uses one script, spaces between CJK and Latin letters or digits, established technical terms and the reader's locale vocabulary, including Taiwan wording for zh-TW.
- Interface labels name actions. Errors say what happened and what to do next.

### Commits and pull requests

- One logical change per PR and per commit. Formatting and import reordering go in their own PR.
- Title PRs and commits `type(scope): subject`, as `CONTRIBUTING.md` defines. The PR title becomes the squash subject.
- Bodies explain the prior failure, why the change is correct and what callers must change. Leave out work diaries.
- Sign every commit. Fix a stuck signing agent rather than bypassing it.
- The human who submits the change is the commit author. Agents add no model or tool attribution (trailers, generated-with text, session links).

## Server mapping

- Every frontend call reaches an existing server endpoint.
- Record a reason for every endpoint without a frontend caller in `tools/api-allowlist.json`.
- Map error codes and statuses to the correct notification levels.
- Browser requests stay on the server's origin; third-party calls go through the server.

## Frontend

### Components and modularity

- Use unified components and finish existing modularization instead of leaving theme or i18n extraction half done.
- Keep literal text in locale files and colors and sizes in tokens. Follow the managed template/component workflow below without duplicating its instructions.
- Follow `CONVENTIONS.md`, "Layout and boundaries" and "Limits", including the fetch boundary and file/function/complexity ratchets.

### Consistency

- Use one visual style and the shared motion duration, easing and triggers. Animate transform and opacity only; respect reduced motion and never make users wait for an exit.
- Use notification levels for their actual meanings in `DESIGN.md`, "Notifications".

### Layout, type and loading

Use the scales, frames and dimensions in `DESIGN.md`; keep values there rather than copying them into rules.

- Give each text role one named size and line height across pages: page, section and card titles, body, small and meta. Pages contain no literal font sizes.
- Use one spacing scale and the same gap for the same relationship: sections, cards, card content, labels and fields. Pages contain no literal pixel values.
- Each page has exactly one title drawn by the shared frame, with consistent position and spacing. Actions sit at the title row's end; pages do not draw separate headers.
- Pages of one kind share a frame width and aligned title/body edges. Put forms in the shared readable column; lists and tables span the frame.
- Fill supported phone, laptop and wide frames naturally or narrow the frame. A half-empty screen or a page-specific side gap is a defect.
- Align content to shared edges, text/actions to column starts and numbers/amounts to ends. Top-align unequal-height cells and baseline-align labels with fields.
- Center sign-in cards, empty states, dialogs and single-column flows on both axes using layout, not guessed padding. Check icon/text centering with CJK text too.
- Keep dates, times, amounts, ids and codes unbroken. Expose truncated values on hover, focus and touch.
- Show each page's own skeleton from first paint at the final frame, title and section sizes. Only loading content gets skeletons; empty and error states are separate. Data arrival does not shift layout, and a spinner does not precede the skeleton.
- Show action loading on the affected button or row, not a full-page spinner. Every click responds visibly; success and failure are explicit.
- Give a view one primary action with an action label, not "OK". Confirm irreversible destructive actions.
- At phone widths, avoid horizontal page scroll, clipping and hover-only information. Tables fit or stack.
- Before review, capture each changed page with real data at phone and desktop widths in light and dark. Empty/error screenshots alone do not verify a page. Show an owner one screen of a new flow before building the rest.

### i18n (if present)

- Complete translations with consistent key naming; no hardcoded, duplicate or unused strings.
- Removing a screen or control also removes its message keys in every locale. `npm run check` fails on unused keys.

### Usability

- Keep flows familiar and easy to use. Before designing a user/admin flow, link mainstream precedents (GitHub, Google, Apple or Microsoft; Stripe, Wise or Revolut for money) and justify deviations.
- Support the project's browsers, screen sizes and themes.

### Accessibility

- Every action works by keyboard with visible focus. Route changes focus the page title.
- The palette meets the WCAG AA thresholds in `REQUIREMENTS.md`, "Numbers"; the pairs that miss them are listed there.

### Performance

- Track bundle size, render cost and memory against measured baselines; avoid unnecessary dependencies. Measure before and after an optimization on the same host.
- Use the existing ceilings in `tools/size-budget.json`. Raising a ceiling needs a maintainer's approval (`REQUIREMENTS.md`, "Numbers").

### Dashboard sessions

Sign in by exchanging the management key once for the server-issued session cookie. Keep no key in script-readable storage.

The sign-in also returns a dashboard token, kept in `localStorage`. A browser sends a cookie to every port of its host name, so another service there can receive the session cookie; `localStorage` is separate for each port. The server accepts the cookie only together with this token, and the token alone opens nothing. Keep no other credential there.

### API error notifications

Test API error-to-notification mapping through a write action that reaches `notify()`, covering the levels in `DESIGN.md`, "Notifications".

<!-- ASTRYX:START -->
Astryx v0.7.35 · 180 components
CLI: run every command as `npx astryx <cmd>` (shown below as `astryx ...`).

SETUP (once, in app entry e.g. main.tsx) — without these, components render unstyled:
  import "@astryxdesign/core/reset.css";
  import "@astryxdesign/core/astryx.css";
  reset.css makes the page follow the OS light/dark setting. Existing app whose own colors don't follow it (no light-dark() or prefers-color-scheme): add :where(html:not([data-theme])) { color-scheme: light } after the imports, plus .dark { color-scheme: dark } if it puts .dark on <html>. A <Theme> doesn't change the app's own colors.

WORKFLOW — start every page from a template, never from scratch:
1. `astryx build "<idea>"` — names the template to scaffold from and the parts it lacks.
2. `astryx template <name> <path>` — scaffold it; keep its frame, gap and padding; replace the content.
3. `astryx component <Name>` to read props before using one; `astryx template <Block>` prints a block example to read for a part it lacks. Astryx names differ from other libraries: buttons, badges, tokens and tabs take their text in `label` (Text, Heading and Link take children), booleans start with `is` or `has` (`isOpen`, `isDisabled`), and every input takes `value` and `onChange`.
Changing an existing page? Keep it: skip step 2 and add components inside its sections; read a block example when it helps.
Before you deliver a build, run `astryx doctor --built <dir>`; don't deliver it if it fails.
When asked to share a page as one file, run `astryx experimental export <page.tsx>`: the file opens anywhere and its controls work; `--reverse` gets the source back.

RULES:
- No <div> — components handle all layout and spacing.
- Read `astryx docs layout` before changing a template's frame.
- Dense data = rows (Table, List/Item), not Card-wrapped lists. Badge = counts only.
- Style with component props first, then the xstyle prop / StyleX tokens. No raw hex/px.
- Palettes and custom colors go through the theme, never :root overrides; so does a denser or roomier app, never gap and padding changes page by page. A change to one kind of part (the sidebar, its selected item, the gaps in a form) is a theme change too, not props on one page. Run `astryx theme add <slug>` to import; in code, extend an imported theme to customize it; `theme eject <slug>` only forks source. See `astryx docs theme`.
- SELF-CHECK: re-read the file; replace any className=, style={{…}}, raw <div>/<span>, imported .css/@apply, or hardcoded #hex/px with the component or the xstyle prop + a token.

`astryx help` lists every command. Key ones beyond the workflow:
  search "<query>"   find any component / hook / doc / template
  discover <words>   integrations you could add
  docs <topic>       getting-started, principles, tokens, theme … (`astryx docs` lists all)
  docs cli           commands and API reference
  docs authoring     build an integration package, and every field it holds
  upgrade --from <old version> --apply   run after a dependency bump
To remove this block, run `astryx init --remove-agents`, which removes it from the agent files at the project root and in the folder you run it in; from any other file it leaves, delete everything from ASTRYX:START to ASTRYX:END.
<!-- ASTRYX:END -->
