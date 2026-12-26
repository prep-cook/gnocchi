// The flows of flows-check.mjs on the height of the tables' rows: all rows of one table have one
// height, at a phone's width, a computer's, and where the details leave a card less room.
import assert from "node:assert/strict";
import { answer } from "./flows-kit.mjs";

const PAGES = [
  "overview",
  "attention",
  "accounts",
  "clients",
  "models",
  "models?tab=rules",
  "models?view=payload",
  "activity",
  "activity?view=logs",
  "activity?view=logs&tab=errors",
  "activity?view=logs&tab=app",
];

/**
 * The row heights of each table and list on the page, those with more than one height. A group's
 * heading ends what is compared, and is not measured itself.
 */
const uneven = () => {
  const found = [];
  for (const list of document.querySelectorAll("[role=main] :is(table, ul, ol)")) {
    let heights = new Map();
    const end = () => {
      // A list's last item is the divider's pixel shorter.
      const all = [...heights.keys()];
      if (Math.max(...all) - Math.min(...all) > 1) found.push([...heights].map(([h, text]) => `${h} "${text}"`).join(", "));
      heights = new Map();
    };
    const rows = list.querySelectorAll(":scope > tbody > tr, :scope > li");
    for (const row of rows) {
      // Where a long table draws only the rows in view, a bare row stands for the others.
      if (row.closest("[aria-hidden=true]") || !row.textContent) continue;
      const height = Math.round(row.getBoundingClientRect().height);
      if (row.querySelector(":scope > [colspan]")) end();
      else if (height) heights.set(height, row.textContent.slice(0, 40));
    }
    end();
  }
  return found;
};

const rows = "[role=main] :is(table tbody tr, ul li, ol li)";

async function measure(page, where) {
  await page
    .locator(rows)
    .first()
    .waitFor()
    .catch(() => assert.fail(`${where}: no rows`));
  // Loaded data only: a skeleton's rows say nothing of the rows to come.
  await page.waitForFunction(() => !document.querySelector("[role=main] .astryx-skeleton"));
  await page.waitForLoadState("networkidle");
  return (await page.evaluate(uneven)).map((heights) => `${where}: ${heights}`);
}

async function everyPage(open, options) {
  const page = await open("overview", options);
  // One key with a name beside one without.
  await answer(page, "/admin/v0/config/resources/client-key", (body) => {
    body.resources[0].description = "Claude Code on the work laptop";
    return body;
  });
  const found = [];
  for (const hash of PAGES) {
    await page.evaluate((hash) => (location.hash = hash), hash);
    await page.waitForTimeout(300);
    // The live requests are read once asked for.
    if (hash === "activity?view=logs") {
      await page.getByRole("button", { name: "Start" }).click();
    }
    found.push(...(await measure(page, hash)));
  }
  return { page, found };
}

const cases = ["--scenario", "cases"];

export const rowFlows = Object.fromEntries(
  Object.entries({
    async "the rows of each table have one height on a phone"({ open }) {
      const { found } = await everyPage(open, { phone: true });
      assert.deepEqual(found, []);
    },
    async "the rows of each table have one height on a computer, with the details open too"({
      open,
    }) {
      const { page, found } = await everyPage(open);
      await page.evaluate(() => (location.hash = "accounts"));
      await page.locator("a[data-row]").first().click();
      await page.waitForTimeout(500);
      found.push(...(await measure(page, "accounts with details")));
      assert.deepEqual(found, []);
    },
  }).map(([name, flow]) => [name, Object.assign(flow, { mock: cases })]),
);
