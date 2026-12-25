// The flows of flows-check.mjs at a phone's width.
import assert from "node:assert/strict";
import { open } from "./flows-kit.mjs";

const PHONE = { width: 390, height: 844 };

/** Goes to another hash of the open page. */
const go = (page, hash) => page.evaluate((next) => (location.hash = next), hash);

export const phoneFlows = {
  async "on a phone the primary action stays beside the title and the others are in a menu"(browser, base) {
    const page = await open(browser, base, "models");
    await page.setViewportSize(PHONE);
    for (const [hash, name, primary, other] of [
      ["accounts?view=providers", "Provider keys", "Add key group", "Edit in Settings"],
      ["models?view=payload", "Payload rules", "Add rule", "Edit in Settings"],
      ["clients", "Client keys", "Add key", "Use with tools"],
      ["models", "Models", "Add alias", "Exclude model"],
    ]) {
      await go(page, hash);
      const title = page.getByRole("heading", { level: 1, name });
      const action = page.getByRole("button", { name: primary, exact: true }).first();
      await title.waitFor();
      await action.waitFor();
      const [text, button] = [await title.boundingBox(), await action.boundingBox()];
      assert.ok(button.y < text.y + text.height, `${name}: ${primary} is under the title`);
      assert.ok(button.x >= text.x + text.width - 1, `${name}: ${primary} covers the title`);
      // One 28 px line beside a 32 px button.
      assert.ok(text.height <= 28 && button.height <= 32, `${name}: the title row is taller`);
      await page.getByRole("button", { name: "More actions" }).first().click();
      await page.getByRole("menuitem", { name: other }).waitFor();
      await page.keyboard.press("Escape");
      // The narrowest phone: no title is cut and nothing makes the page scroll sideways.
      await page.setViewportSize({ width: 320, height: 640 });
      const cut = await title.evaluate(
        (h1) => h1.scrollWidth > h1.clientWidth || document.documentElement.scrollWidth > innerWidth,
      );
      assert.equal(cut, false, `${name}: cut at 320 px`);
      await page.setViewportSize(PHONE);
    }
    await page.getByRole("button", { name: "More actions" }).first().click();
    await page.getByRole("menuitem", { name: "Exclude model" }).click();
    await page.getByRole("dialog").getByText("Model or pattern").first().waitFor();
  },

  async "on a phone the filter row in the body stands 16 px from the title and from the list"(browser, base) {
    const page = await open(browser, base, "accounts");
    await page.setViewportSize(PHONE);
    for (const hash of ["accounts", "accounts?view=providers"]) {
      await go(page, hash);
      await page.locator("[role=main] tbody tr").first().waitFor();
      const gaps = await page.evaluate(() => {
        let column = document.querySelector("[role=main] .astryx-layout-content");
        while (column.children.length === 1) column = column.children[0];
        const [band, list] = Array.from(column.children, (el) => el.getBoundingClientRect());
        const title = document.querySelector('[role=main] h1, [role=main] [aria-level="1"]');
        const { top, height } = title.getBoundingClientRect();
        // The title stands in the middle of a 32 px row.
        return [band.top - (top + height / 2 + 16), list.top - band.bottom].map(Math.round);
      });
      assert.deepEqual(gaps, [16, 16], hash);
    }
  },

  async "on a phone a Chinese title keeps one line and the primary action shows its short label"(browser, base) {
    const page = await open(browser, base, "accounts?view=providers");
    // At 390 px the title, the menu and the whole label fit.
    await page.setViewportSize({ width: 320, height: 640 });
    // The session cookie keeps the page signed in.
    await page.evaluate(() => localStorage.setItem("cooker-locale", "zh-TW"));
    await page.reload();
    const title = page.getByRole("heading", { level: 1, name: "供應商金鑰" });
    const action = page.getByRole("button", { name: "新增金鑰分組", exact: true }).first();
    const showsLabel = async (label) => {
      for (let tries = 0; tries < 50 && (await action.innerText()).trim() !== label; tries++)
        await page.waitForTimeout(100);
      assert.equal((await action.innerText()).trim(), label);
    };
    await showsLabel("新增");
    const isOneLine = await title.evaluate((h1) => {
      const text = document.createRange();
      text.selectNodeContents(h1);
      return text.getBoundingClientRect().height < text.getClientRects()[0].height * 1.5;
    });
    assert.ok(isOneLine, "the title breaks");
    const [text, button] = [await title.boundingBox(), await action.boundingBox()];
    assert.ok(button.y < text.y + text.height, "the action is under the title");
    // With room for it the label is whole again.
    await page.setViewportSize({ width: 700, height: 844 });
    await showsLabel("新增金鑰分組");
  },

  async "on a phone the drawer opens a page"(browser, base) {
    const page = await open(browser, base, "overview");
    await page.setViewportSize(PHONE);
    await page.getByRole("button", { name: /navigation|menu/i }).first().click();
    await page.getByRole("link", { name: "Logs", exact: true }).click();
    await page.waitForURL(/#activity\?view=logs$/);
    await page.getByRole("heading", { level: 1, name: "Logs" }).waitFor();
  },

  async "on a phone every settings field starts under its label, and a switch ends the first line"(browser, base) {
    const page = await open(browser, base, "settings?section=routing");
    await page.setViewportSize(PHONE);
    const rows = page.locator("#settings-group");
    await rows.getByRole("switch").first().waitFor();
    const boxes = async (role) => {
      const all = await rows
        .getByRole(role)
        .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()));
      return all.filter((box) => box.width > 0);
    };
    // A duration and the numbers, all in one column, once the phone layout has replaced the wide one.
    const isPhoneLayout = (starts) => starts.length >= 4 && Math.max(...starts) < PHONE.width / 4;
    let starts = [];
    for (let tries = 0; tries < 50 && !isPhoneLayout(starts); tries++) {
      await page.waitForTimeout(100);
      starts = [...(await boxes("textbox")), ...(await boxes("spinbutton"))].map((box) => box.x);
    }
    assert.ok(isPhoneLayout(starts), `fields start at ${starts}`);
    assert.ok(Math.max(...starts) - Math.min(...starts) <= 2, `fields start at ${starts}`);
    // The frame around an input, which also holds its unit, ends where its row does.
    const ends = await rows.evaluate((panel) => {
      const inputs = [...panel.querySelectorAll('input[type="text"], input[role="spinbutton"]')];
      const right = panel.getBoundingClientRect().right;
      return inputs
        .filter((el) => el.getBoundingClientRect().width > 0)
        .map((el) => right - el.parentElement.getBoundingClientRect().right);
    });
    assert.ok(ends.length >= 4, `${ends.length} fields`);
    assert.ok(ends.every((gap) => Math.abs(gap) <= 2), `fields end ${ends} px before their row`);
    assert.ok((await boxes("switch")).every((box) => box.x > PHONE.width / 2), "a switch wrapped");
  },

  async "on a phone Connect account and Use with a tool open in the same place"(browser, base) {
    const page = await open(browser, base, "clients");
    await page.setViewportSize(PHONE);
    const places = [];
    for (const id of ["connect", "use"]) {
      await go(page, `clients?open=${id}`);
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("button", { name: "Back" }).waitFor();
      // A dialog moves a little while it opens.
      await dialog.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
      places.push(await dialog.boundingBox());
      await go(page, "clients");
      await dialog.waitFor({ state: "hidden" });
    }
    assert.deepEqual(places[0], places[1]);
  },
};
