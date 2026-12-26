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
  // Loaded data only: a skeleton's rows say nothing of the rows to come.
  await page.waitForFunction(() => !document.querySelector("[role=main] .astryx-skeleton"));
  await page.waitForLoadState("networkidle");
  await page
    .locator(rows)
    .first()
    .waitFor()
    .catch(() => assert.fail(`${where}: no rows`));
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
    async "a phone's list of models marks the provider of each"({ open }) {
      const page = await open("models", { phone: true });
      await measure(page, "models");
      const unmarked = await page.locator("[role=main] tbody tr").evaluateAll((trs) =>
        trs
          .filter((tr) => tr.cells.length > 1 && !tr.querySelector("[role=img][aria-label]"))
          .map((tr) => tr.textContent),
      );
      assert.deepEqual(unmarked, []);
    },
    async "the client keys' rows have one height at 1440, 390 and 320 px"({ open }) {
      // One key of each state, one of them without a name.
      const page = await open("clients");
      const found = [];
      for (const width of [1440, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        // The page takes a moment to be drawn for the new width.
        await page.waitForTimeout(200);
        found.push(...(await measure(page, `clients at ${width} px`)));
        for (const text of ["Limit reached", "100%"]) {
          const box = await page.locator("[role=main]").getByText(text).first().boundingBox();
          assert.ok(box.height < 30, `"${text}" wraps at ${width} px`);
        }
        if (width === 1440)
          for (const text of ["Copy", "Set up a tool"]) {
            const word = page.locator("[role=main] tbody").getByText(text, { exact: true }).first();
            const isCut = await word.evaluate((e) => e.scrollWidth > e.clientWidth);
            assert.ok(!isCut, `"${text}" is cut`);
          }
      }
      assert.deepEqual(found, []);
    },
  }).map(([name, flow]) => [name, Object.assign(flow, { mock: cases })]),
);
