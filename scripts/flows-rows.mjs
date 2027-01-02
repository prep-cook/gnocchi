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

/** The buttons of the rows' last cells that reach past their cell, which cuts them. */
const cutActions = (page) =>
  page.locator("[role=main] tbody td:last-child button").evaluateAll((buttons) =>
    buttons
      .filter((button) => {
        const own = button.getBoundingClientRect();
        const cell = button.closest("td").getBoundingClientRect();
        return own.left < cell.left || own.right > cell.right;
      })
      .map((button) => button.ariaLabel ?? button.textContent),
  );

/** Whether the page's last table stands in a card whose border can be seen. */
const isFramed = (page) =>
  page
    .locator("[role=main] table")
    .last()
    .evaluate((table) => {
      const { borderTopWidth, borderTopColor } = getComputedStyle(table.closest(".astryx-card"));
      const isClear = borderTopColor === "transparent" || /[,/] ?0\)$/.test(borderTopColor);
      return parseFloat(borderTopWidth) > 0 && !isClear;
    });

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
    async "a computer's table keeps its card and its row height where the page is narrow"({ open }) {
      const page = await open("overview");
      const found = [];
      for (const hash of ["clients", "models", "models?view=payload", "activity?tab=cost"]) {
        await page.evaluate((hash) => (location.hash = hash), hash);
        const insets = [];
        for (const [width, hasFrame] of [
          [1440, true],
          [1024, true],
          [390, false],
        ]) {
          await page.setViewportSize({ width, height: 900 });
          await page.waitForTimeout(300);
          const where = `${hash} at ${width} px`;
          found.push(...(await measure(page, where)));
          assert.equal(await isFramed(page), hasFrame, `the card of ${where}`);
          assert.deepEqual(await cutActions(page), [], `actions cut in ${where}`);
          const inset = await page
            // The last table: a chart keeps its figures in one of its own before it.
            .locator("[role=main] table")
            .last()
            .locator("tbody td:not([colspan])")
            .first()
            .evaluate((cell) => getComputedStyle(cell).paddingBlockStart);
          insets.push(inset);
        }
        assert.equal(insets[1], insets[0], `the density of ${hash}`);
        assert.notEqual(insets[2], insets[0], `the density of ${hash} on a phone`);
      }
      assert.deepEqual(found, []);
    },
    async "a shown key is whole from 1440 px on, in rows of one height"({ open }) {
      const page = await open("clients");
      await page.getByRole("button", { name: /^Show: / }).first().click();
      const shown = page.getByRole("button", { name: /^Copy the key of / });
      const heights = new Set();
      for (const width of [1440, 1600, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(300);
        const isWhole = await shown.evaluate((key) => key.scrollWidth <= key.clientWidth);
        assert.ok(isWhole, `a cut key at ${width} px`);
        const row = page.locator("[role=main] tbody tr").first();
        heights.add(Math.round((await row.boundingBox()).height));
      }
      assert.equal(heights.size, 1, `row heights ${[...heights]}`);
    },
    async "a wider window shares its room between the name and the bar, or the texts"({ open }) {
      const page = await open("clients");
      // The places of the columns that grow: the row's name with the bar, or a table's text columns.
      for (const [hash, growing] of [
        ["clients", [0, 2]],
        ["accounts", [1, 4]],
        ["models", [0, 1]],
        ["models?tab=rules", [0, 1, 2]],
        ["models?view=payload", [0, 1, 2]],
        ["activity", [0, 2]],
        ["activity?tab=cost", [0, 5]],
      ]) {
        await page.evaluate((hash) => (location.hash = hash), hash);
        await page.waitForTimeout(300);
        const widths = [];
        for (const width of [1440, 1600]) {
          await page.setViewportSize({ width, height: 900 });
          await measure(page, `${hash} at ${width} px`);
          const heads = page.locator("[role=main] table").last().locator("thead th");
          widths.push(await heads.evaluateAll((ths) => ths.map((th) => th.offsetWidth)));
        }
        const [before, after] = widths;
        const grown = after.flatMap((width, i) => (width > before[i] + 1 ? [i] : []));
        assert.deepEqual(grown, growing, `the columns of ${hash} that grow`);
      }
    },
    async "every header of the sources table is whole in each language"({ open }) {
      const page = await open("activity");
      for (const [locale, name] of [
        ["en", "Failure rate"],
        ["zh-CN", "失败率"],
        ["zh-TW", "失敗率"],
      ]) {
        await page.evaluate((l) => localStorage.setItem("cooker-locale", l), locale);
        await page.reload();
        // The chart's own table, which only a screen reader meets, comes first.
        const heads = page.locator("[role=main] table").last().locator("thead th");
        // Only a loaded table sorts, and its sort marks take room.
        await heads.last().getByRole("button", { name }).waitFor();
        for (const width of [1440, 1280, 1024]) {
          await page.setViewportSize({ width, height: 900 });
          await page.waitForTimeout(150);
          const cut = await heads.evaluateAll((ths) =>
            ths.flatMap((th) =>
              [th, ...th.querySelectorAll("*")]
                .filter((e) => getComputedStyle(e).overflowX !== "visible")
                .filter((e) => e.clientWidth > 1 && e.scrollWidth > e.clientWidth)
                .map((e) => `${th.innerText.trim()}: ${e.scrollWidth} in ${e.clientWidth}`),
            ),
          );
          assert.deepEqual(cut, [], `headers cut at ${width} px in ${locale}`);
        }
      }
    },
    async "a card of accounts shows plans and states whole and never scrolls sideways"({ open }) {
      const page = await open("accounts");
      for (const width of [1920, 1440, 1436, 1434, 1280, 1100]) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(200);
        const faults = await page.locator("[role=main] table").evaluateAll((tables) =>
          tables.flatMap((table) => {
            const { scrollWidth, clientWidth } = table.parentElement;
            const texts = [...table.querySelectorAll("th, td:nth-child(3) *, td:nth-child(4) *")];
            return [
              ...(scrollWidth > clientWidth ? [`${scrollWidth} in ${clientWidth}`] : []),
              ...texts
                .filter((e) => e.clientWidth > 1 && getComputedStyle(e).overflowX !== "visible")
                .filter((e) => e.scrollWidth > e.clientWidth)
                .map((e) => e.textContent),
            ];
          }),
        );
        assert.deepEqual(faults, [], `at ${width} px`);
      }
    },
    async "a wider window makes no column of the models or the costs narrower"({ open }) {
      const page = await open("models");
      for (const hash of ["models", "activity?tab=cost"]) {
        await page.evaluate((hash) => (location.hash = hash), hash);
        let before = [];
        // Both sides of each width at which a column starts or stops growing.
        for (const width of [1120, 1163, 1165, 1197, 1199, 1290, 1397, 1405, 1407, 1431, 1433, 1440]) {
          await page.setViewportSize({ width, height: 900 });
          await page.waitForTimeout(200);
          await measure(page, `${hash} at ${width} px`);
          const table = page.locator("[role=main] table").last();
          const now = await table
            .locator("thead th")
            .evaluateAll((ths) => ths.map((th) => th.offsetWidth));
          const isWhole = await table.evaluate(
            ({ parentElement: place }) => place.scrollWidth <= place.clientWidth,
          );
          assert.ok(isWhole, `${hash} scrolls sideways at ${width} px`);
          const lost = before.flatMap((was, i) => (now[i] < was - 1 ? [`${i}: ${was} to ${now[i]}`] : []));
          assert.deepEqual(lost, [], `narrower columns of ${hash} at ${width} px`);
          before = now;
        }
      }
    },
    async "the client keys' rows have one height at 1440, 1024, 390 and 320 px, a shown key's too"({
      open,
    }) {
      // One key of each state, one of them without a name.
      const page = await open("clients");
      const found = [];
      await page.getByRole("button", { name: /^Show: / }).first().click();
      const shown = page.getByRole("button", { name: /^Copy the key of / });
      const key = await shown.textContent();
      for (const width of [1440, 1024, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        // The page takes a moment to be drawn for the new width.
        await page.waitForTimeout(200);
        found.push(...(await measure(page, `clients at ${width} px`)));
        assert.deepEqual(await cutActions(page), [], `actions cut at ${width} px`);
        assert.equal(await shown.textContent(), key);
        assert.ok((await shown.boundingBox()).height < 30, `the key wraps at ${width} px`);
        for (const text of ["Limit reached", "100%"]) {
          const box = await page.locator("[role=main]").getByText(text).first().boundingBox();
          assert.ok(box.height < 30, `"${text}" wraps at ${width} px`);
        }
      }
      assert.deepEqual(found, []);
    },
  }).map(([name, flow]) => [name, Object.assign(flow, { mock: cases })]),
);
