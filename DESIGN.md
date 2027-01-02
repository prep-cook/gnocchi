---
name: gnocchi
description: A quiet operator console. Warm grey carries hierarchy; peach marks what to act on; other hues carry state.
---

# Design language

The dashboard lets one operator keep many provider accounts healthy behind one local endpoint. The operator opens it to answer three questions, in this order: whether the proxy can serve now, which account needs attention, and what the tools just sent. Every screen supports scanning a long list and acting on one row; no screen is designed for reading.

The product rules in `PRODUCT.md` apply. Where that file and this one disagree on visual or size clauses, this file takes precedence.

## Principles

1. **Grey carries hierarchy, hue carries state.** Surfaces, text and controls use the warm greys. Peach, the one accent, marks what the operator can act on: the primary button, links and the focus ring; its lighter tone draws chart volume. Every other hue marks a state (ready, cooling, failing).
2. **One way to draw each thing.** Use one row, one list, one detail panel, one dialog, one form field and one notice. Use Astryx components first; a local component exists only when two screens need it.
3. **Dense, not cramped.** Row height and type follow Astryx's console scale. Numbers use tabular figures; identifiers (model IDs, keys, paths, file names) use the mono family.
4. **State is never colour alone.** Every state is an icon with words; active navigation changes weight and background, not only hue.
5. **Motion reports; it does not decorate.** Use one motion module and Astryx durations, and disable all motion under `prefers-reduced-motion`.

## Colour

There is one palette, light and dark. Its values are written once, as roles in `src/themes/site/siteTheme.ts`; every token takes a role, and nothing else in the repository names a colour value except the logo files `public/favicon.svg` and `docs/logo*.svg`, which cannot read the theme and repeat the logo tone and ink.

| Role | Light | Dark | Used for |
| --- | --- | --- | --- |
| ink | #241E1C | #EAE7E6 | Body text, icons, text on a muted fill, inverted surfaces |
| sub | #625855 | #B9B3B1 | Secondary text and icons, info |
| control | #8F8785 | #76706E | Outline of inputs and controls, neutral badge fill, disabled and placeholder icons |
| line | #E6E2E0 | #393433 | Borders, dividers, skeleton, track |
| body | #F8F5F4 | #1A1615 | Page background |
| surface | #FFFFFF | #242120 | Cards, side nav, content |
| raised | #FFFFFF | #2E2A29 | Popovers, menus, dialogs that float |
| wash | ink at 4 % | white at 5 % | Hover, muted surface, group band |
| strong wash | ink at 9 % | white at 10 % | Pressed and selected rows, info fill |
| accent | #EA6A50 | #F98B6F | Primary button fill (label #241E1C / #1A1615) |
| accent text | #B84832 | #F98B6F | Links, accent icons, focus ring |
| chart | #DD8461 | #E8A182 | Request volume in charts |
| logo | #EB664C | #FB896D | The logo's tone (`--color-data-categorical-orange`) |
| error | #BA4B65 | #E07C8D | Failing, red Token (error log level), failures in charts |
| warning | #935F01 | #EEBC4A | Cooling, yellow Token (warning log level) |
| success | #237C40 | #5DC47E | Ready |

- The grey scale is closed: ink, sub, control, line, body, surface (with raised, its floating step in dark), and the two washes. A new grey is not added; a new hue needs an owner.
- Theme: `siteTheme.ts` sets colour tokens and font families on Astryx's own look, and sets every colour token of the library but the numbered data ramps, which no chart uses, so no other grey, blue, yellow or red comes through (`siteTheme.test.ts`). It does not extend the neutral theme, whose component rules bring greys the tokens cannot reach; only neutral's icons (lucide) are used. The palette has no blue: info, and Astryx's blue, cyan and purple, are grey. The focus ring takes the accent as text, because the accent itself is 2.90:1 on the page. `astryx theme build` writes `site.*`, which the entry loads.
- Both modes are first-class; the theme follows the system by default. Mode takes one click: a ghost icon button flips light and dark relative to what is shown, and until the first press the page follows the system. Mode (with "follow the system") and language are also in the settings dialog. The choice is stored and applied before the first render.
- A state takes one of five looks: `attention` (error), `waiting` (warning), `ready` (success), `info` and `off` (both sub). It is a lucide icon in that colour with its words in secondary text beside it (`StateText`). Banner and badge fills are the hue at 12 % (18 % in dark) with ink text, because the hue on its own tint misses 4.5:1.
- Contrast limits and the measured pairs are in `REQUIREMENTS.md`; `siteTheme.test.ts` checks the text pairs in both modes.
- Drop shadows keep the library's translucent black. The dialog scrim is the mode's darkest tone, translucent.
- Text tokens are not fill tokens.
- Code in the config editor and the diffs: keys and keywords accent text, strings success, numbers and constants warning, punctuation and comments sub, the rest ink.

## Type

- Fonts: Figtree, then the system sans stack, for body and headings; the system monospace stack for code. The app imports the Figtree faces from `@fontsource/figtree` (in `src/themes/site/index.ts`), so it makes no third-party request. There is no per-locale font rule, so CJK text falls to the system fonts the browser picks for the page language.
- Scale: the library's default (base 14, ratio 1.2); the theme sets no size. Body, label, code and h4 14 on a 20 px line; section and card title (h3) 17/24; page title (h2) 20/28, announced as level 1; a figure is a heading at the page title's size; supporting text 12/20.
- Weights are 400, 500 and 600 only. Headings are semibold in every locale, and the theme sets the library's bold to 600.
- An action on a page, in a row or in the details panel is a button with an icon and words, and the same action has the same icon everywhere. Dialog footers, the rows of Settings, "Done", "Clear", "Try again" and "Show more" are words alone, and a way to another page is a link. A row's actions show the icon alone, with the words as its tooltip and, with the row's name, as its label; each keeps its place from row to row, the delete last. A "⋯" menu holds actions only on a phone and where a card, a table or the title row is too narrow for them.
- The toast region is in the browser's top layer only while a toast is up. A dialog, a detail sheet, a menu, a list and a tooltip are in the page only while they are open: dialogs through `useIsPresent.ts`, everything else through `tools/closed-layers-plugin.ts`, which turns on the library's own option for it. Password managers count dialogs and popovers, open or closed, and every change of a `popover` attribute, and turn off their own menu after a few in 5 seconds. So nothing but the toast region may add or remove that attribute on an element that is in the page, and the button that shows a typed key has the browser's own tooltip (`title`), because a tooltip of the library over it counts each time the pointer passes. A page at rest has no layer, or on a phone one, Astryx's closed navigation drawer.
- Controls are the library's: `--size-element-sm` 28 (row actions, icon buttons with a 16 px glyph), `md` 32 (buttons, inputs), `lg` 36. Radii are the library's.

## Layout

Every screen starts from an Astryx template and is built from the library's components. Spacing inside one template's own composition stays as that template writes it.

| Screen | Template | File |
| --- | --- | --- |
| Shell | `shell-side-nav` | `src/app/Shell.tsx` |
| Overview | `dashboard-alert-rail` | `src/app/pages/OverviewPage.tsx` |
| Needs handling | `incident-console` | `src/features/attention/Attention.tsx` |
| Accounts | `table-collapsible` | `src/app/pages/AccountsPage.tsx` |
| Client keys | `table-page` | `src/features/keys/ClientKeys.tsx` |
| Models, aliases and exclusions | `table-grouped` | `src/features/models/Models.tsx` |
| Payload rules | `table-page` | `src/features/payload/PayloadRules.tsx` |
| Usage, Cost | `dashboard`, its tables `table-collapsible` | `src/features/usage/Usage.tsx`, `src/features/usage/Cost.tsx` |
| Application log, live requests | `table-filter` | `src/features/logs/AppLog.tsx`, `src/features/logs/LiveRequests.tsx` |
| Error logs | `table-page` | `src/features/logs/ErrorLogs.tsx` |
| Details beside a list | `table-filter`, its panel | `src/components/Details.tsx` |
| Settings | `settings-dialog` | `src/app/settings/SettingsDialog.tsx` |
| Sign-in | `login-card` | `src/app/SignIn.tsx` |
| Add an account, Set up a tool | `form-wizard-dialog` | `src/components/Wizard.tsx` |
| Add key and the other form dialogs | The `DialogFormDialog` block, its fields as in `contact-form` and `payment-form` | `src/features/keys/AddKeyDialog.tsx` |
| JSON editor | The `DialogFormDialog` block | `src/components/ConfigEditor.tsx` |

Where a template and the Accounts table differ in the frame, the density or the head of a table, Accounts wins.

### Routes

There are six hash routes. A second page of a route is a view (`?view=`), and a task over a page is a dialog (`?open=`). The side nav lists the pages in titled sections: Overview and Needs handling first, without a title; Accounts (Accounts, Client keys); Models (Models, Payload rules); Records (Usage, Logs). Settings stands in the footer. The table is `navSections` in `src/app/routes.ts`. Sign-in is not a route.

| Route (`#id`) | Answers first | What it shows |
| --- | --- | --- |
| Overview (`overview`) | Can it serve, what comes back next, and what needs a person? | A tile per provider, each a link to its accounts: usable of all (accounts and API key groups), the mean quota left, one line that says when one more account is usable (where none waits, when a quota resets), then the requests and the failures (in the failure colour when there are any), over a bar for each ten minutes on small axes, with its failed part in the same colour. Under a pointer a bar shows its time span, requests and failures in the tooltip of the Usage chart; the bars are part of the tile's link. A rail beside them lists what needs handling and what comes back soon, five rows each; on a phone it stands under the tiles. With nothing to serve with, the steps to a first request instead |
| Needs handling (`attention`) | What can only a person bring back? | Accounts, then API keys, one row each with the reason and one button; the details stand beside the list. What recovers by itself, runs low or was switched off is not here. The side nav shows the count |
| Accounts (`accounts`) | Which account needs attention, and what has each left? | Every account and API key group, one collapsible card per provider that has something (`table-collapsible`), problems first. `?q=` searches all the cards; `?provider=<id>`, `?type=account` or `key`, and `?state=` filter them; `?open=<account or key group>` shows its details beside them. Accounts and API key groups are selected, switched and deleted alike, together; only accounts have a token to renew |
| Clients (`clients`) | Which key do I use, and how do I revoke one? | One table of client keys, each by its name with the masked key beside it, with its state, limit and expiry, a switch and a search by name. Dialogs: Add key (`?open=add`) and Edit, which set the limits, and Set up a tool (`?open=use`), which the toast after adding a key also offers, with that key chosen |
| Models (`models`) | Which models can clients ask for, and which can nothing serve now? | Two tabs, models and rules, each one table in foldable groups. The models include those the OpenAI-compatible groups list, under the group's name. A model goes by the name clients ask for, and its other names stand beside it; where an alias has replaced the provider's name, that name stands there too, and the price still goes by it. Why it cannot be used stands there too, on a phone under the name. A column shows the price, on a phone the line under the name; "Set price" in the row and in the details opens its dialog. View: Payload rules (`?view=payload`), one row per rule in the order the server applies them. The add forms are `?open=alias` and, on Payload rules, `?open=add` |
| Activity (`activity`) | Does something fail, where does traffic come from, and what is it worth? | Usage, with two tabs. Requests: the traffic of all sources or a chosen one, then the figures by provider. Cost (`?tab=cost`): four figures of the last 30 days (`&days=7` or `90`), the cost per day, and a table by provider, client key or model (`&by=client_key`, `&by=model`). View: Logs (`?view=logs`), with tabs for live requests, the application log and error logs; an error log opens beside the list, its first 200 kB as text and the whole file as a download |

- Two dialogs open over any page: Add an account (`?open=connect`) and Settings (`?open=settings&section=<id>`, with `&setting=<path>` at one field). Closing one drops its own query keys.
- One hash form: `#<route>[/<arg>][?<query>]`. A hash that names no route opens the first page. The page's tab, search, filter, sort and open item live in the hash, so Back restores them; the searches on Logs and Client keys do not, because a pasted key fragment would land in the browser's history. The logs' filter does (`&filter=`): a level, `failed`, or on the live tab the id of one key group (`src/lib/logsHref.ts`).
- The sign-in page renders none of the signed-in app: the shell and its pages are their own chunks (`src/app/chunks.ts`). Every load starts the shell and the current page's chunk while the session cookie is checked. recharts and the settings dialog load on demand.
- After sign-in, the browser fetches every route's chunk when it is idle, so the first visit to a page does not wait for it. Queries are fresh for 30 s (`src/app/queryClient.ts`); a page entered again shows its cached data while it refetches.

### Shell (`shell-side-nav`)

- Astryx `AppShell` with the side nav only; there is no top bar. `SideNav` is `collapsible` and `resizable` (240 px default, 220 to 420).
- Header: `SideNavHeading` with the brand mark (`BrandIcon`) and "gnocchi", linking to the first page.
- Body: Search, which opens "Go to page" and shows its keys except on a touch device, then one `SideNavSection` per entry of `navSections`; no group collapses. The current page uses Astryx's own selected item.
- Collapsed rail: headings hide and every page becomes one icon with its name as a tooltip. The width and the collapsed state persist through `resizable.autoSaveId`.
- Footer: Settings and Sign out, then the icon row (`footerIcons`) with the language menu, the colour-mode toggle and the link to the project on GitHub: 28 px, and 32 px in the phone's bar, as its menu button.
- "Go to page" (`CommandPalette`) opens with Ctrl/Cmd+K or Search on every page and lists the pages, then the dialogs and add forms. From two characters on it also finds settings by name, models by ID and accounts by name, at most 8 of each, after the pages, and opens the setting's field or the details. It reads the cached lists and requests nothing before a search. Its foot names the keys.
- A server that cannot be reached is a banner at the top of the page (`src/app/ServerUnreachable.tsx`). Once a request gets no answer, `/healthz` is asked every 10 s; the banner stands while that fails too, and the page reads again when it answers.
- Phones (below Astryx `md`): AppShell's own phone bar and drawer.
- After sign-in and after every page change, focus moves to the page's title without a ring.

### Settings (`settings-dialog`)

- One dialog holds every setting. The side lists the sections under what they change: this server (routing, access, network, requests, logs, advanced), this browser (appearance), help (about). A search above them shows matching settings from every section. On a phone the sections are tabs, and the dialog reads as the template's narrow shell: a small title with the close button, the search, the tabs, then the section's title and description.
- A setting is one row: icon, name, one line of explanation, control. Rows that belong together share a card with a small title (`src/app/settings/SettingsRows.tsx`). Values too large for a row open in the JSON dialog.
- Changes to the server collect until "Save changes", which shows them for review before it writes; closing with unsaved changes asks first. A refused save leaves the review open with the reason. Appearance applies at once.
- Access starts with the management key: "Set new key" opens a form dialog that takes it twice and signs out every browser. It ends with a Passkeys card: the passkey address, an ordinary setting; one row that says what a passkey is for, with "Add a passkey", or why passkeys do not work here, with "Use this address" when that would do; then one row per passkey with its delete button, at any address. Adding and deleting are form dialogs that ask for the management key again, which is kept nowhere. Deleting signs out every browser, and the sign-in page says why.
- Logs holds the price list's source; the row under it says which list is in use, when it was updated, and why the last update failed.
- Advanced ends with a Backup card: Export downloads the configuration without secrets, named with the date; Import opens a dialog that says what happens to stored keys, shows how many resources the file adds, changes and removes, and writes on one confirmation.
- Sign-in keeps its own language and mode controls at the page's top end, because the side nav is not there yet.

### Sign-in (`login-card`)

- The logo, then one flat card with the template's padding (8), centred: the title, a status line (icon, host, and whether `GET /healthz` answers, rechecked every 10 s while the tab is shown), the key field with a show/hide button, "Remember on this device", the primary button, and the help as a closed `Collapsible`.
- The button is never greyed out. With an empty field it focuses the field and shows the field's error; while signing in it shows the busy state, and one press sends one request.
- Sign-in errors are the field's error status, so the field describes them.
- The key is the first way in. Where the server and the browser both take passkeys, the template's divider and one secondary button, "Sign in with a passkey", stand below it; the form waits up to 2 s for that answer, so nothing moves. Only a press opens the browser's prompt. A cancelled prompt says nothing, signing in with the key takes the prompt back, and a refusal stands under the button.
- Under the card a ghost button, "Check a key's quota", puts the lookup of a client key in the card's place: one field and one button, then the key's state, the tokens or the amount left, its reset and expiry and, where the server shows it, what each provider's accounts have left. "Back to sign-in" returns. The key and the answer are kept in that view alone. While a lookup runs the field is read-only, so the answer belongs to the key shown. Opening the lookup ends a passkey sign-in that still waits at its prompt, and the button is off while the management key is being checked.

### Wizards (`form-wizard-dialog`)

Adding an account and setting up a tool are wizards of three steps in one frame (`src/components/Wizard.tsx`): the title and the stepper on top, one step in the body, two buttons at the foot. Choices are cards. A wizard opened for one provider starts at that provider's own step. A sign-in moves on by itself when the provider answers. Where the provider sends the browser to `localhost` and the dashboard is open on another machine, the step has two numbered parts, both open: sign in and approve, then paste the address of the page that did not load.

### Pages

- Every page renders in `src/app/PageFrame.tsx`: `Layout height="fill"` with the padding set once, `LayoutHeader`, `LayoutContent` and, for details, a `LayoutPanel` at the end that stands beside the whole page. The title sits at the same place on every page.
- The header is a title row, then the page's tabs, then a list's search and filters, with no divider. It stays while the content scrolls. A warning or an error is the page's own banner.
- On Accounts, three vertical lines run down every card: the provider's mark and the checkboxes, its name and the rows' names, its chevron and the rows' menus. Rows stand problems first (accounts that need a person or wait, then key groups with a key that fails or with every key cooling), then soonest back, then by name; no column sorts. A row asks for something only where something is to be done (sign in again, verify the account, reset the cooldown), then has its switch and its menu.
- All rows of one table have one height; under a group heading that holds for the rows of the group. In a phone's row, and in a narrower card, the first line is the name; the second starts with the state, and what the state asks for follows on that line as a text link. Further facts stand on these lines, never on a third one: a model's alias and a masked key stand beside the name. A client key shown in full stands under the name, or beside it in a phone's row, on one line that is cut where it does not fit; the tooltip has the whole key, and a press on the key copies it.
- The client keys' table has three widths (`layout.ts`): whole; under `keysStackedBelow` with the expiry under the state and the limit's bar over its words, which leaves room for a whole key down to `keysTightBelow`, in rows of the same height; under `keysNarrowBelow` a phone's rows, with the use of the limit and the percent after the state and no bar, and every action but the switch in a menu. A limit counts tokens or US dollars, which a `SegmentedControl` over its one field chooses; each kind keeps its number while the dialog is open. The limit, its period and the expiry are set in the add and edit dialogs, and a refusal stands at its field. When a count starts anew is in the tooltip of the use and in the edit dialog, under the period; the same line says so when saving restarts the count, as another kind or another period does. A used amount has two decimals and a limit is written as it was set: `$3.20 / $10`.
- What a row says:
  - A ready account with models cooling says so in Ready's icon and colour: "Ready · N models cooling" in the details and on a phone, "Ready · N cooling" in the column. The details name each model and when it is back, and the row's menu resets the cooldown.
  - A key group says the same of its keys: "Cooling" or "Back in 2h" once every key waits, with the row's button, and until then "Ready · N keys cooling" (or models), with the reset among the row's actions. The reset ends the waits of exactly the keys that wait; the details name each and reset it alone.
  - The type is the account's plan where the server names one (Codex, Antigravity, xAI) or a quota check read one (Claude), else "Account"; a key group's is "API key".
  - Two accounts of one card with the same name have the plan (where theirs differ) or else the file name beside the name.
  - A low quota says when it resets behind the state ("Ready · Resets in 2h"), unless the line says what the account waits for (cooling models, a time back, a sign-in).
  - A ready Codex account with a full window and credits left says "Using credits" in place of the bar, and "+credits" under the percent where the percent stands alone: "Credits" there would read as none left.
  - Quota kept past a refused sign-in is drawn disabled, with its age in a tooltip. A key group's quota cell is empty to the eye and reads "Not applicable".
  - The "Requests" header names the period the server counts, in a tooltip and in its accessible name.
- A card draws its first 10 rows and adds up to 50 more at a press, and always the open and the focused row. A key group with a problem stands among the first rows.
- A column with short, known contents (state, type, date, number, percent, switch, actions) has the fixed width of its longest content in the three languages (`layout.columns`). The column that identifies the row (name, key, model, address) first gets what its normal longest content needs; the room beyond that it shares with the table's bar, which grows with the window and has at least about 120 px where there is room. Where a table has no bar, its text columns share the room, so that at 1920 px none stands empty for more than about a third of the table. On Models and in the cost table a wider window makes no column narrower: the name keeps its width while the others grow to their share.
- No table scrolls sideways: its columns give way by the width of its place, not of the window (`useWidth`). Its card and its density follow the window alone (`layout.phone`); only a provider's card takes a phone's density with a phone's rows. A card's table under 1136 px shows the type as its icon and drops the requests; under 966 px the quota is the percent alone and the state stands under the name with its link; under 540 px, and in the other tables at the widths in `layout.ts`, the rows are a phone's. In place of a quota a key group shows how many keys and models it holds. On a phone a row is its name over its state, and checkboxes appear after the page menu's "Select several", until Done.
- The details of an account add its plan, file name and when its token was last renewed, each where set, and link to its live requests. Under them is the form of its own settings with one Save: note, priority, weight and retries, then proxy, model prefix, request headers and excluded models under "More settings", which stands open when one of them is set. The list leaves those four out, so they are read with the account itself, the proxy's password and the header values masked. A refusal by the server stands at its field, without a toast. An account without a stored document has no form. Those of a key group list one line per key (masked key, or "Key N" where the server masks a short key whole; requests, failed, "Failing" where half or more failed, and for a key that waits when it is back and its reset), the first 10 and then the rest at a press, and link to its live requests ("View requests").
- On Accounts the actions on the selection float over the end of the list, as wide as the cards, so nothing above moves and the search and the filter stay in reach. Every row, an account's or a key group's, has a checkbox. A selection spans cards and outlasts a search, a filter and folding; a card's header checkbox means the rows of that card that match, drawn or not; the bar and the delete question say how many selected rows are not shown: filtered out, past a card's cut or in a folded card. The bar counts each kind ("3 accounts and 2 API keys selected"). Each action reaches what it can: enable, disable and delete both kinds, renew the tokens of the accounts alone. The accounts go in one batch request and the key groups in one config write after it; the notice after a switch offers to undo the key groups' part.
- A proxy is three fields one below the other wherever it is set, for an account, a key group or the server (`ProxyField`): address, user name, password. A URL pasted with a login is taken apart at once. A stored password is never shown and stays for the same address and user name; with another one the field asks for it again. A proxy that the server cannot show says so in its place and can be replaced or removed.
- The title row is as tall as a button (32 px) and always one line. Its end holds the secondary controls, then at most one primary action. Where they do not fit, the secondary ones go into a menu; if that is not enough, the primary action shows its short label and keeps the full one as its accessible name (`src/app/useTitleFit.ts`).
- A section's title, a card's name and a provider's title have their icon before them (`Titled`); a page's title has none.
- Cards hold a few related facts: a figure, a group of settings. Every table is `DataTable` and stands in a card with padding 0, as wide as the search and the buttons above it; a provider's card holds its heading and its table. On a phone a table has no frame. Lists are flat with hairline dividers; where a page shows two or more (Needs handling), each stands in a card with padding 0 and `spacious` rows, and on a phone they stay flat.
- What a row opens is one component, `Details`, always in one order: name, state, one sentence, what can be done, the facts, the record. Where the window is narrower than 1024 px it is a bottom sheet.
- A fact's label stands beside its value, in a column of `layout.detailLabel`; a long value wraps under itself. A value that is a list or code stands under its own heading in the record.
- A view has one primary button. A button in the details is primary only where the page has no primary button of its own.
- A list that its search or filter narrows ends its toolbar with the number of rows left and Clear; with none left it shows the search icon, a title and Clear filters. Both are `src/components/Narrowed.tsx`. On a phone the count may take a second row.
- The application log and the live requests can be long: `WindowedTable` is `DataTable` that draws only the rows in view, and the open and focused ones wherever they are.
- The record of a failed live request is the provider's failure text, then the request log, each in the log's code block with copy. The failure text is cut at 200 kB and is held with its record in the tab's memory. A record over an hour old is dropped when the next batch arrives or the page is opened again, and every record at sign-out.

### States

`src/lib/triage.ts` is the only mapping from a state to what it asks of the operator, and `src/components/stepState.ts` gives each its icon and colour. An account state the dashboard does not know counts as one that needs a person.

- Accounts: needs handling, comes back by itself, runs low, serves, switched off.
- A price is input and output in US dollars per million tokens: `$3 / $15`, a range (`$2–3 / $10–15`) where the providers of a model differ, and "No price" where there is none; 0 is free. "Custom" beside it marks a price of the operator's own, `×0.3` the multiplier of an API key group, and the details give the price at each provider. In a form an empty field keeps the list price, which stands in it as the placeholder.
- A cost is an estimate at the operator's own prices and the price list, and one line under the figures says so, names the date of the list and links to the prices. Usage without a known price reads "No price", never $0.00; a row or a total that leaves out part of its tokens says so. Amounts are US dollars with two decimals, and "< $0.01" below one cent.
- Unknown is not zero: a figure or a count without a history reads "—", a counted zero reads 0, and a rate of no requests is "—". A period that a heading names comes from the buckets it counts. An Overview count whose key report is unread reads "—", and its rail never says that nothing needs handling.
- A time that the server writes without a zone is its clock, shown as written and named so, with the date unless it is today's.
- API key groups: needs handling (no key, no model, every key failing), partly working, serves, unknown (no usage report has been read), switched off.
- Models: nothing can serve it now, available, partly excluded, excluded, not listed by any key, provider not connected. The last three are no task. A model is in the first group only when no ready account or key serves its ID; a state or a list that is unknown puts none there.

### Roles

A role that repeats across pages has one value. Spacing, heading levels and card use come from the house style; type, control heights and radii from the library. Spacing inside one template's own composition stays as that template writes it. Values are in `src/themes/site/roles.ts` and `layout.ts`; `check:ui` enforces the type rows, and `npm run measure` the rendered values.

| Role | Value |
| --- | --- |
| Page padding | 6 (24 px), 4 (16 px) below Astryx `md`; the body ends with 10 (40 px) |
| Content width | The full width |
| Header | The title row (32 px, title 20/600), then tabs and filters, 16 px apart |
| Section gap | 6 (24 px) between a page's sections |
| Card gap | 4 (16 px) between cards, between blocks inside one card and between a form's fields |
| Heading gap | 3 (12 px) between a section's or a block's heading and what it heads (`roles.gap.heading`) |
| Card | One style: `Card` with the theme's radius, hairline border, padding 5 (20 px), or 0 around rows |
| Table density | `spacious`, each row as tall as one with buttons (`layout.tableRow`); on a phone `balanced` |
| Heading levels | Page title drawn at level 2 (20 px); section, card and details title at 3 (17 px); inside a card at 4; `accessibilityLevel` gives the outline; one level 1 per page; never two headings stacked |
| Text types | `body` content and cells (14); `supporting` the line under a title and hints (12); `label` a field label; `code` identifiers (model IDs, keys, paths); `inherit` text inside another text. A `Heading` takes no `type` |
| Text size and weight | No size. Weight: `semibold` for emphasis |
| Primary action | At most one per page, 32 px, at the header's end |
| Row actions | `ghost`, `sm`: 28 px with a 16 px glyph, in the table's last column (`actionsColumn`), right after the row's switch (`switchColumn`); on Accounts they end under the card's chevron |
| Links | Accent text, no underline; navigation is a link, an action is a button |
| Numbers | Every numeric column: `Text hasTabularNumbers`. A shortened number has three digits and K, M or B in every language (`compact`): 796M |
| Detail panel | 380 px (320 to 480), padding 6. Where the window is narrower than 1024 px (`useHasPanelRoom`) a `BottomSheet height="tall"` |
| Skeleton | Each region renders `Skeleton`s in the shape and size of its content: `LineSkeleton` is as tall as its text's line, `DataTable` without rows yet draws its own columns; a refetch keeps the previous data on screen |

Measured limits (`npm run measure`): CLS during load ≤ 0.02; the first region moves ≤ 2 px from its skeleton to its content; each page's answer element is inside 1440×900 and 390×844.

### Keyboard

A row's name is a link or a button that opens its details, so each row's details are one Tab stop and Enter away; its menu is the next stop. Astryx Table has no arrow-key movement between rows, and none is added. Escape closes the details and returns focus to the row. Ctrl/Cmd+K opens "Go to page". `/` puts the focus into the page's search field, except while typing, with a dialog open, while an IME composes or with a modifier (`src/app/searchKey.ts`). Ctrl/Cmd+S in Settings, its review and the JSON editor does what the primary button shown there does (`SaveKey`). There are no other shortcuts.

## Components

| Need | Use |
|---|---|
| Rows | `DataTable` (`src/components/DataTable.tsx`), which sets the frame, density, loading rows and empty state of every table; `List` where a row has one button |
| A number | `NumberInput` with its unit in `units`; a priority has none |
| A length of time | `DurationField`: a number joined to its unit; a value it cannot show exactly stays text |
| A number of tokens as a limit | `UnitField`, which `DurationField` is built on, with the units Token, K, M and B |
| The price of a model | `PriceFields` (`src/components/PriceFields.tsx`): input, output, cache read and cache write, two in a row |
| Model names | `ModelsField` for several, `ModelField` for one (`src/components/ModelsField.tsx`): both suggest the served models, which `useServedModelNames` reads once the field is used |
| A choice that changes the field or the table under it | `SegmentedControl`, for two or three short words |
| Any other choice | `Selector`, with `hasSearch` where the list can be longer than eight |
| State | `StateText` (`src/components/Titled.tsx`): icon and words, the icon in the state's colour |
| Detail | `Details` in PageFrame's panel, a `BottomSheet` where the window is narrower than 1024 px |
| Edits | `FormDialog` (Astryx `Dialog purpose="form"`, 480 px, Cancel at the start and the primary action at the end, as in every dialog; while the action runs Cancel is disabled and only the primary button is busy); config edits show what changes and reread before write |
| Several steps | `Wizard` and its `Choices` |
| Key test | `TestButton` joined to an upstream key's field, the result under it; where the form has a model field, "Use these models" adds the listed ones (`src/components/UpstreamKeyTest.tsx`) |
| Quota windows | Astryx `ProgressBar` with label and reset time; amber from where an account counts as low (`LOW_FROM`), red once used up. In the accounts table a low quota says when it resets behind the row's state. Windows of one model group or feature stand under its name in the details; a Codex account's row counts its main limits alone. A window the provider gives no number for has its name and reset time and no bar |
| Credits and usage resets | In the details of a Codex or Claude account, under its windows and only once a check has answered: a fact for each thing the provider told, and nothing for what it did not. "Reset usage" stands among the actions, and its words say why it is off. A Codex account also has "Credits after the limit" with what is known of the setting. The provider never tells it, so it is no switch: the line reads "Current setting not known" until a change was confirmed in this tab |
| An account that Google wants verified | `VerifyButton` (`src/components/VerifyButton.tsx`), a link to `https://accounts.google.com/` alone. The state is "Verification needed" and stands under Needs handling while the server holds the link. The details have one such button, first among the actions, also where only a quota check was refused for it; that check's reason stands in the place of the failed read. Both go once a later check or test of the account succeeds or its cooldown is reset |
| The models of an account | A dialog with a search, the count and a copy button on each name. The excluded ones stand last, marked "Excluded" |
| The test of an account | A dialog with one `ModelField` that offers the models that can be tested, empty for the server's choice, and a line that says the request counts towards the account's usage. The result stands in the dialog: the model and its time, or the status and the provider's reply. Closing it ends the request. With no model to test the field says so and "Test" is off |
| Charts | See Charts |
| Writes | Busy button, one write at a time, success toast, failure toast that stays with the server's text; deletes confirm in `AlertDialog`, and an edit that removes has a destructive primary button. The toast of a saved alias, exclusion, payload rule or setting offers "Undo" (`src/app/undo.ts`): it restores the revision before, refuses after another change, and is not offered when the save changed a secret |
| Notices | See Notifications |

## Notifications

| Level | Meaning | Where |
|---|---|---|
| `success` | An action the user started finished | Toast, auto-dismiss |
| `info` | Neutral fact the user should know now | Toast, auto-dismiss |
| `warning` | Something works but needs attention (account cooling, setting ignored by this server) | Banner on the page. A lasting state (an account cooling) is rendered by the page from its data and stays while the state lasts; a warning sent through `notify()` is an event and stays until dismissed or the page changes |
| `error` | An action failed or a read failed | Banner for reads; toast that stays for a failed action, or a banner in the open dialog that holds what the server refused |

`notify()` accepts only these four levels. Toasts sit at the bottom end, one at a time.

## Motion

Motion covers press feedback, toast entry and exit and panel open and close. There are no page transitions and no row entrance stagger: a list that refreshes every 10 s must not move.

One component is restyled, for reduced motion: `Bone` (`src/components/LineSkeleton.tsx`) sets a skeleton's opacity to 1 under `prefers-reduced-motion`, because Astryx holds the pulse at its faintest step there, too faint to see.

## Charts

- Charts use recharts; Astryx has no chart component. They live in one module (`src/components/charts/`), loaded on demand.
- The traffic is two charts: requests, and under them failures on their own scale. Usage shows every source or the chosen one.
- The cost is one chart with a bar per day; a day without usage keeps its empty slot.
- Colours are theme tokens passed as CSS variables: requests and the cost take `--color-data-categorical-blue`, which the theme sets to the chart role, and failures `--color-error`.
- `isAnimationActive` is off: the 10 s poll must not replay an animation.
- Hover or focus shows a bucket's tooltip, and the arrow keys step through buckets; a mouse click draws no browser outline, and keyboard focus draws Astryx's focus ring.
- Bars, grid lines across the value axis only. The plot is 14rem high, 12rem on a phone, and the failures 8rem (`src/themes/site/charts.ts`).
- Charts draw only what the API has: total and failed requests in twenty 10-minute buckets, and the cost of up to 90 days. The same numbers follow as a table for a screen reader.
- Without a history the plot's box shows a compact `EmptyState` "No data yet", and with a history but no request "No requests in this period". The box keeps the plot's height.

## Not doing

- No gradients, glass or glow.
- No top bar: the brand is the side nav's heading, and the page title is the page's h1.
- No custom selected-item decoration and no style overrides on Astryx navigation components, or on any component: the theme sets tokens only (gate: `check:ui`; a `components` block in a theme source fails). The one exception is under Motion.
- No disabled-grey primary buttons: a primary action stays pressable and explains itself (with focus and a field error, or a banner) instead of greying out.
- No long explanatory paragraphs above data: none under the title; what needs saying is a collapsed section or one muted note after the data.
- No second accent: peach in its places (primary button, links, focus ring, chart volume) and no other hue outside a state.
- Icons are the component library's defaults and there is no app registry: use a semantic name from the theme where one fits the meaning (`calendar`, `wrench`, `search`, `copy`, `check`, `eyeSlash` and similar; the list is `npx astryx docs icons available-names`), otherwise a lucide component passed straight to `Icon` or an `icon` prop and typed with Astryx's `IconProps["icon"]`. There is no `registerIcons` and no second icon set, and template icons (heroicons) become lucide. The logo is three dumplings with no tile behind them, in the palette's logo tone, drawn only by `src/app/Brand.tsx`: `BrandIcon` in the side nav, with two grooves each, and `BrandLogo` above the sign-in card, with three grooves and the name in Baloo 2's letters. `public/favicon.svg` has no grooves, which a 16 px tab cannot show (gate: `check:ui`; any `<svg>`, `<path>` or `registerIcons` fails).
- No per-page colours, spacings or font sizes: the Roles table holds the one value per role.
