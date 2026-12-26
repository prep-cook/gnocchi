// UI adapter for the React dashboard (src/). Every selector the harness uses lives here; the
// harness itself knows nothing about the markup. Only built pages are listed: a page joins `pages`
// when its route does.
//
// To measure another implementation, copy this file to adapters/<name>.mjs, change the selectors and
// expressions, and run with --ui <name>.
//
// Expressions are JavaScript source strings evaluated in the page. They see `ctx`:
//   ctx.n      number of accounts the mock serves
//   ctx.title  the expected page heading
//
// Astryx AppShell renders the page area as <div role="main">, not <main>.

const pageReady =
  "(() => { const m = document.querySelector('[role=main]'); const h = m && m.querySelector('h1, [aria-level=\"1\"]'); return !!h && h.textContent.trim().startsWith(ctx.title) && !m.querySelector('[aria-busy=\"true\"]') && !m.querySelector('.astryx-skeleton'); })()";

/** Account rows of the Accounts cards: each has a selection checkbox beside its switch. */
const box = "input[type=checkbox]:not([role=switch])";
const rows = `[role=main] tbody tr:has(${box})`;
// Each provider's card has a table of its own; "select all" is the first card's.
const allRows = `[...(document.querySelector('[role=main] table')?.querySelectorAll('tbody ${box}') ?? [])]`;
const counted =
  "[...document.querySelectorAll('[role=main] table')].reduce((n, t) => n + Number(t.getAttribute('aria-rowcount') ?? 0), 0)";
const toolbar = '[role=main] [aria-label="Actions on the selected accounts"]';
const panel = '[role=group][aria-label^="Details of "]';
/** The tables count every account (aria-rowcount) and rows are painted. */
const firstView = `(${pageReady}) && ${counted} >= ctx.n && !!document.querySelector('${rows}')`;
// Every card has mounted the rows it draws, known by their names' links: its first 10, or all.
const everyRow =
  "[...document.querySelectorAll('[role=main] table[aria-rowcount]')].every((t) => t.querySelectorAll('tbody a[data-row]').length >= Math.min(10, t.getAttribute('aria-rowcount') - 1))";

export default {
  id: "react",
  label: "React dashboard (src/, Astryx)",

  login: {
    key: "input[type=password]",
    submit: "form button[type=submit]",
    // Shown once the session is open.
    done: '[role=main] :is(h1, [aria-level="1"])',
    // Shown when sign-in is refused.
    error: "form [role=alert]",
  },

  /** Hash route of a page, as the app reads it (src/app/routes.ts). */
  hash: (id) => `#${id}`,

  /** The built pages. `title` is the English heading each page renders. Settings is a dialog. */
  pages: [
    { id: "overview", title: "Overview" },
    { id: "accounts", title: "Accounts" },
    { id: "clients", title: "Client keys" },
    { id: "models", title: "Models" },
    { id: "activity", title: "Usage" },
  ],
  pageReady,

  /**
   * M1 "first view". A card draws its first rows only, and on the first paint those in view.
   * Overview shows no row per account; it is listed when it is ready, which its skeletons hold back
   * until the account list has arrived.
   */
  listed: { accounts: firstView, overview: pageReady },

  /** M1 "all rows", for the pages that paint the rows below the window after the first view. */
  mounted: { accounts: `(${firstView}) && ${everyRow}` },

  /** Accounts in the cards' table models. */
  rowCount: counted,

  /**
   * M5 interactions on Accounts. "Every row" is every drawn row of the first card; the selection
   * toolbar and the panel are the page-wide signs that the state changed.
   */
  interactions: [
    {
      name: "select all",
      target: `[role=main] thead ${box}`,
      done: `(${allRows}).length > 0 && (${allRows}).every((c) => c.checked) && !!document.querySelector('${toolbar}')`,
    },
    {
      name: "deselect all",
      target: `[role=main] thead ${box}`,
      done: `(${allRows}).every((c) => !c.checked) && !document.querySelector('${toolbar}')`,
    },
    {
      name: "select one row",
      target: `${rows} ${box}`,
      done: `(${allRows}).filter((c) => c.checked).length === 1`,
    },
    {
      name: "unselect one row",
      target: `${rows} ${box}`,
      done: `(${allRows}).every((c) => !c.checked)`,
    },
    {
      name: "expand row",
      target: `${rows} td:nth-child(2) a`,
      done: `!!document.querySelector('${panel}')`,
    },
    {
      name: "collapse row",
      target: `${panel} button[aria-label="Close details"]`,
      done: `!document.querySelector('${panel}')`,
    },
  ],

  /**
   * A failed /admin/v0 request the UI provokes on purpose is not a coverage gap: on load it asks
   * whether the browser holds a session, and a cold context has none.
   */
  isExpectedProbe: ({ method, url, status }) =>
    status === 401 && method === "GET" && url === "/admin/v0/session",
};
