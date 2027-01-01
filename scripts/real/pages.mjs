// Every page of the dashboard with real traffic behind it, in both themes and at two widths.
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { dialog, rows, until } from "../flows-kit.mjs";
import { pageTitle } from "../page-title.mjs";
import { CLIENT, go, MODEL, press, recording } from "./kit.mjs";
import { makeTraffic } from "./traffic.mjs";

const LIVE = "activity?view=logs";
const PAGES = {
  overview: "Overview",
  attention: "Needs handling",
  accounts: "Accounts",
  clients: "Client keys",
  models: "Models",
  "models?view=payload": "Payload rules",
  activity: "Usage",
  "activity?tab=cost": "Usage",
  [LIVE]: "Logs",
  "activity?view=logs&tab=app": "Logs",
  "activity?view=logs&tab=errors": "Logs",
};
const SECTIONS = ["routing", "access", "network", "requests", "logs", "advanced", "about"];

/** Every key of the message catalog, which a page shows where a translation is missing. */
async function messageKeys() {
  const folder = new URL("../../src/i18n/", import.meta.url);
  const files = readdirSync(folder).filter((name) => name.endsWith(".ts"));
  const catalogs = await Promise.all(files.map((name) => import(new URL(name, folder))));
  return catalogs.flatMap((catalog) => Object.keys(catalog.default.en));
}

/** Starts Live requests and sends one, so that the page is looked at while it runs. */
async function follow({ ask }, page) {
  await press(page, "Start");
  assert.equal((await ask(CLIENT, MODEL)).status, 200);
  // The four of the traffic and this one.
  await until(async () => (await rows(page).count()) === 5, "the request just sent");
}

/** Waits until nothing on the page loads any more, and fails on what no page may show. */
async function checkPage(page, hash, keys) {
  await until(
    async () => (await page.locator("[aria-busy=true]").filter({ visible: true }).count()) === 0,
    `${hash} loaded`,
  );
  const alerts = await page.getByRole("alert").filter({ hasText: /\S/ }).allInnerTexts();
  assert.deepEqual(alerts, [], `${hash}: an error banner`);
  const { text, wide } = await page.evaluate(() => ({
    text: document.body.innerText,
    wide: document.documentElement.scrollWidth - innerWidth,
  }));
  assert.ok(wide <= 0, `${hash}: ${wide} px wider than the window`);
  assert.deepEqual(text.match(/\b(NaN|undefined|null)\b.*/g), null, hash);
  const words = new Set(text.split(/[^\w.]+/));
  assert.deepEqual(keys.filter((key) => words.has(key)), [], `${hash}: a raw translation key`);
}

const whole = (theme, width) =>
  async function (env) {
    await makeTraffic(env);
    const keys = await messageKeys();
    const phone = width < 500;
    const page = await env.visit("overview", {
      phone,
      prepare: async (p) => {
        env.watch(p);
        await p.addInitScript((name) => localStorage.setItem("cooker-theme", name), theme);
      },
    });
    await env.signIn(page);
    await page.setViewportSize({ width, height: phone ? 852 : 900 });
    assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
    for (const [hash, title] of Object.entries(PAGES)) {
      await go(page, hash);
      await pageTitle(page, title).waitFor();
      if (hash === LIVE) await follow(env, page);
      await checkPage(page, hash, keys);
    }
    for (const section of SECTIONS) {
      await go(page, `overview?open=settings&section=${section}`);
      const name = section[0].toUpperCase() + section.slice(1);
      await dialog(page).getByRole("heading", { name, exact: true }).first().waitFor();
      await checkPage(page, section, keys);
    }
  };

export const pageJourneys = {};
for (const theme of ["light", "dark"])
  for (const width of [1440, 393]) {
    const journey = whole(theme, width);
    journey.config = recording;
    pageJourneys[`pages: every page is whole in the ${theme} theme at ${width} px`] = journey;
  }
