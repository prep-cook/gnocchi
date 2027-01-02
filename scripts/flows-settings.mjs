// The flows of flows-check.mjs in the Settings dialog: search, review and save, the question about
// unsaved changes, a write someone else got in first, the update check, colour mode and language.
import assert from "node:assert/strict";
import { configure, dashboard, dialog, refusal, shows, until, writes } from "./flows-kit.mjs";
import { pageTitle } from "./page-title.mjs";
import { signIn } from "./sign-in.mjs";

/** Waits for the page to be painted in `mode`: a dark page draws its title in light ink. */
const painted = (page, mode) =>
  until(async () => {
    const isDark = await pageTitle(page).evaluate((title) => {
      const paint = document.createElement("canvas").getContext("2d");
      paint.fillStyle = getComputedStyle(title).color;
      paint.fillRect(0, 0, 1, 1);
      const [r, g, b] = paint.getImageData(0, 0, 1, 1).data;
      return r + g + b > 384;
    });
    return isDark === (mode === "dark");
  }, `a ${mode} page`);

const choose = async (page, field, option) => {
  await dialog(page).getByRole("combobox", { name: field }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
};

const requestLog = async (page) =>
  page.evaluate(async (headers) => {
    const config = await (await fetch("/admin/v0/config/effective", { headers })).json();
    return (config.config ?? config).observability?.logs?.["request-log"] === true;
  }, await dashboard(page));

/** The dialog, with the request log switched on and not saved. */
async function change(page) {
  await page.getByRole("button", { name: "Settings" }).click();
  await dialog(page).getByRole("textbox", { name: "Search settings" }).fill("request log");
  await dialog(page).getByRole("heading", { name: "Search results" }).waitFor();
  await dialog(page).getByRole("switch", { name: "Request log" }).check();
  await shows(page, "1 unsaved change");
}

async function save(page) {
  await page.getByRole("button", { name: "Save changes" }).click();
  await dialog(page).getByRole("heading", { name: "Review changes" }).waitFor();
  await dialog(page)
    .getByText(/request-log: true/)
    .waitFor();
  await dialog(page).getByRole("button", { name: "Save 1 change" }).click();
}

export const settingsFlows = {
  async "a duration is a number and its unit, and is written as the server reads it"({ open }) {
    const page = await open("overview");
    const path = "routing/session-affinity-ttl";
    const show = async (value) => {
      await configure(page, [{ op: "set", path, value }]);
      await page.goto(new URL("#overview?open=settings&section=routing", page.url()).href);
      await page.reload();
    };
    const name = "Affinity duration";
    // The field alone, not the group around it; beside a unit it adds "number" to the group's name.
    const field = dialog(page)
      .getByLabel(new RegExp(`^${name}( number)?$`))
      .and(page.locator("input"));
    const unit = dialog(page).getByRole("combobox", { name: `${name} unit` });
    // What one unit cannot say exactly stays text.
    await show("1h500ms");
    await until(async () => (await field.inputValue()) === "1h500ms", "the text of the duration");
    assert.equal(await unit.count(), 0);
    await show("1h30m");
    await unit.filter({ hasText: "minutes" }).waitFor();
    assert.equal(await field.inputValue(), "90");
    await unit.click();
    await page.getByRole("option", { name: "hours", exact: true }).click();
    // An emptied number is refused in words, and does not come back by itself.
    await field.fill("");
    await field.press("Tab");
    await shows(page, "Enter a duration from 1 second");
    assert.equal(await field.inputValue(), "");
    await field.fill("2");
    await field.press("Tab");
    const sent = writes(page);
    await page.getByRole("button", { name: "Save changes" }).click();
    await dialog(page).getByRole("button", { name: "Save 1 change" }).click();
    await shows(page, "Settings saved.");
    assert.equal(JSON.parse(sent[0].body).ops[0].value, "2h");
  },

  async "HTTPS without its files is refused at their fields"({ open }) {
    const page = await open("overview?open=settings&section=network");
    await dialog(page).getByRole("switch", { name: "Use HTTPS" }).check();
    const save = page.getByRole("button", { name: "Save changes" });
    await save.click();
    await shows(page, "Fix Certificate file before you save.");
    await shows(page, "HTTPS needs this file.");
    await dialog(page).getByRole("textbox", { name: "Certificate file" }).fill("/etc/cooker/cert.pem");
    await save.click();
    await shows(page, "Fix Key file before you save.");
    await dialog(page).getByRole("textbox", { name: "Key file" }).fill("/etc/cooker/key.pem");
    await save.click();
    await dialog(page).getByRole("heading", { name: "Review changes" }).waitFor();
  },

  async "in Settings a unit keeps round corners, and the cards scroll away below the heading"({
    open,
  }) {
    const page = await open("overview?open=settings&section=routing");
    const unit = dialog(page).getByRole("combobox", { name: / unit$/ }).first();
    await unit.waitFor();
    const corner = await unit.evaluate(
      (e) => getComputedStyle(e.parentElement).borderEndEndRadius,
    );
    assert.notEqual(corner, "0px", "the unit's corner in Routing");

    await page.evaluate(() => (location.hash = "#overview?open=settings&section=access"));
    await page.setViewportSize({ width: 1440, height: 560 });
    const hint = dialog(page).getByText("Who can open the dashboard.", { exact: true });
    await hint.waitFor();
    await dialog(page).getByRole("switch").first().waitFor();
    const space = await hint.evaluate((text) => {
      const area = [...text.closest("dialog").querySelectorAll(".astryx-layout-content")].at(-1);
      area.scrollTop = 60;
      const { top } = area.getBoundingClientRect();
      return { scrolled: area.scrollTop, gap: top - text.getBoundingClientRect().bottom };
    });
    assert.equal(space.scrolled, 60);
    assert.ok(Math.abs(space.gap - 10) < 1, `${space.gap} px under the description`);
  },

  async "closing Settings with a change asks before it is dropped"({ open }) {
    const page = await open("overview");
    await change(page);
    await page.keyboard.press("Escape");
    const question = page.getByRole("alertdialog", { name: "Discard unsaved changes?" });
    await question.getByRole("button", { name: "Keep editing" }).click();
    await question.waitFor({ state: "hidden" });
    await shows(page, "1 unsaved change");
    await dialog(page).getByRole("button", { name: "Close", exact: true }).click();
    await question.getByRole("button", { name: "Discard changes" }).click();
    await page.locator("dialog[open]").waitFor({ state: "detached" });
    assert.equal(await requestLog(page), false);
    await page.getByRole("button", { name: "Settings" }).click();
    await dialog(page).getByRole("heading", { name: "Routing" }).waitFor();
    assert.equal(await page.getByText("1 unsaved change").count(), 0);
  },

  async "a new management key is typed twice, and signs this browser out"({ open }) {
    const page = await open("overview?open=settings&section=access");
    await dialog(page).getByRole("button", { name: "Set new key" }).click();
    const sent = writes(page);
    const field = (name) => dialog(page).getByRole("textbox", { name });
    const save = () => dialog(page).getByRole("button", { name: "Save", exact: true }).click();
    await field(/^New key/).fill("flow-new-key");
    await field(/^Repeat the new key/).fill("flow-other-key");
    await save();
    await shows(page, "The two keys differ.");
    assert.deepEqual(sent, []);
    await field(/^Repeat the new key/).fill("flow-new-key");
    await save();
    await shows(page, "Management key changed. Sign in with the new key.");
    const [op] = JSON.parse(sent[0].body).ops;
    assert.deepEqual(op, {
      op: "set",
      path: "management/secret-key",
      value: "flow-new-key",
      expect: "$secret",
    });
    await signIn(page, "flow-new-key");
    await dialog(page).getByRole("button", { name: "Set new key" }).waitFor();
  },

  async "the provider order and the upstream deadlines are edited from Advanced"({ open }) {
    const page = await open("overview?open=settings&section=advanced");
    for (const [name, path] of [
      ["Provider order", "routing/providers"],
      ["Upstream deadlines", "requests/upstream-timeouts"],
    ]) {
      await dialog(page)
        .getByRole("button", { name: `Edit ${name}` })
        .click();
      await dialog(page).getByText(path, { exact: true }).waitFor();
      await dialog(page).getByRole("button", { name: "Cancel" }).click();
      await dialog(page).getByText(path, { exact: true }).waitFor({ state: "detached" });
    }
  },

  async "an alpha version links to the releases page in place of the update check"({ open }) {
    const page = await open("overview?open=settings&section=about");
    await dialog(page).getByRole("link", { name: "View releases" }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Check for updates" }).count(), 0);
  },

  async "an update check that finds a newer release says so and links to it"({ open }) {
    const page = await open("overview?open=settings&section=about");
    await dialog(page).getByRole("button", { name: "Check for updates" }).click();
    await shows(page, "Update available: v1.3.0");
    const link = dialog(page).getByRole("link", { name: "View releases" });
    assert.match(await link.getAttribute("href"), /^https:\/\/github\.com\/.+\/releases$/);
  },

  async "an update check says that it failed, or that there is no newer release"({ open }) {
    const page = await open("overview?open=settings&section=about");
    const path = "**/admin/v0/server/latest-version";
    await page.route(path, (route) => route.fulfill(refusal(500, "internal", "No answer.")));
    const check = dialog(page).getByRole("button", { name: "Check for updates" });
    await check.click();
    await shows(page, /Could not check: ./);
    await page.unroute(path);
    await check.click();
    await shows(page, "Up to date");
    assert.equal(await page.getByRole("link", { name: "View releases" }).count(), 0);
  },

  async "the side bar and Appearance change the colour mode, which a reload keeps"({ open }) {
    const page = await open("overview");
    await painted(page, "light");
    await page.getByRole("button", { name: "Switch to dark mode" }).click();
    await painted(page, "dark");
    await page.reload();
    await painted(page, "dark");
    // A dark browser tells the button's "light" apart from "System".
    await page.emulateMedia({ colorScheme: "dark" });
    await page.getByRole("button", { name: "Switch to light mode" }).click();
    await painted(page, "light");
    await page.reload();
    await painted(page, "light");
    await page.emulateMedia({ colorScheme: "light" });

    await page.goto(new URL("#overview?open=settings&section=appearance", page.url()).href);
    await choose(page, "Light or dark", "Dark");
    await painted(page, "dark");
    await page.reload();
    await painted(page, "dark");
    await choose(page, "Light or dark", "System");
    await painted(page, "light");
    await page.emulateMedia({ colorScheme: "dark" });
    await painted(page, "dark");
    await page.reload();
    await painted(page, "dark");
    await page.emulateMedia({ colorScheme: "light" });
    await painted(page, "light");
  },

  async "a language chosen in Appearance is the page's, and a reload keeps it"({ open }) {
    const page = await open("overview?open=settings&section=appearance");
    await choose(page, "Language", "繁體中文");
    const inChinese = async () => {
      await dialog(page).getByRole("combobox", { name: "深淺色" }).waitFor();
      await pageTitle(page, "概覽").waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.lang), "zh-TW");
    };
    await inChinese();
    await page.reload();
    await inChinese();
  },

  async "a setting found by search is stored by its first save"({ open }) {
    const page = await open("overview");
    await change(page);
    await save(page);
    await shows(page, "Settings saved.");
    assert.equal(await requestLog(page), true);
  },

  async "a write someone else got in first is refused and said"({ open }) {
    const page = await open("overview");
    await change(page);
    // Someone else writes the same setting while the page holds its copy.
    await configure(page, [{ op: "set", path: "observability/logs/request-log", value: false }]);
    await save(page);
    await page
      .getByText(/changed on the server/i)
      .first()
      .waitFor();
    assert.equal(await requestLog(page), false);
    // The review stays, against the server's value now, and saving again goes through.
    await dialog(page)
      .getByText(/request-log: false/)
      .waitFor();
    await dialog(page).getByRole("button", { name: "Save 1 change" }).click();
    await shows(page, "Settings saved.");
    assert.equal(await requestLog(page), true);
  },

  async "a refused setting is named in the review, without a toast, and its text stays"({ open }) {
    const page = await open("overview?open=settings&section=access");
    const why = "the configuration is invalid";
    const at = ["/allowed-hosts/0", "setting/management"];
    await page.route("**/admin/v0/config/apply", (route) =>
      route.fulfill(refusal(422, "invalid_config", why, ...at)),
    );
    const field = dialog(page).getByRole("textbox", { name: "Allowed host names" });
    await field.fill("a b/c");
    await field.press("Tab");
    await dialog(page).getByRole("switch", { name: "Show account quota in key lookups" }).click();
    await page.getByRole("button", { name: "Save changes" }).click();
    await dialog(page).getByRole("button", { name: "Save 2 changes" }).click();
    const alert = dialog(page).getByRole("alert");
    await alert.getByText("Setting: Allowed host names", { exact: true }).waitFor();
    // A toast comes only as the save ends, after the banner.
    await until(
      async () => (await dialog(page).locator("[aria-busy=true]").count()) === 0,
      "the end of the save",
    );
    const toasts = page.getByRole("region", { name: /toast|notification/i });
    assert.equal(await toasts.getByText(/does not accept/).count(), 0, "no toast");
    await dialog(page).getByRole("button", { name: "Cancel" }).click();
    assert.equal(await field.inputValue(), "a b/c");
    // Another value has not been refused yet.
    await field.fill("router.example");
    await field.press("Tab");
    await page.getByRole("button", { name: "Save changes" }).click();
    await dialog(page).getByRole("heading", { name: "Review changes" }).waitFor();
    assert.equal(await dialog(page).getByText(/does not accept/).count(), 0);
  },

  async "a failed read before the save stays a toast"({ open }) {
    const page = await open("overview");
    await change(page);
    await page.getByRole("button", { name: "Save changes" }).click();
    const toasts = page.getByRole("region", { name: /toast|notification/i });
    const dismiss = toasts.getByRole("button", { name: "Dismiss notification" });
    // Neither a read's 403 nor its 400 says that a value was refused.
    for (const status of [403, 400]) {
      await page.route(
        "**/admin/v0/config/revisions*",
        (route) => route.fulfill(refusal(status, "unavailable", "not now")),
        { times: 1 },
      );
      await dialog(page).getByRole("button", { name: "Save 1 change" }).click();
      await dismiss.click();
      await dismiss.waitFor({ state: "detached" });
    }
  },

  async "a refused field is named in the banner of its JSON editor"({ open }) {
    const page = await open("overview?open=settings&section=advanced");
    const why = "the configuration is invalid";
    const at = ["/upstream-timeouts/total-seconds", "setting/requests"];
    await page.route("**/admin/v0/config/apply", (route) =>
      route.fulfill(refusal(422, "invalid_config", why, ...at)),
    );
    await dialog(page).getByRole("button", { name: "Edit Upstream deadlines" }).click();
    await dialog(page).getByRole("textbox", { name: "JSON text" }).fill('{ "total-seconds": 9 }');
    await dialog(page).getByRole("button", { name: "Review changes" }).click();
    await dialog(page).getByRole("button", { name: "Save", exact: true }).click();
    const alert = dialog(page).getByRole("alert");
    await alert.getByText("Field: total-seconds", { exact: true }).waitFor();
  },

  async "a toast is read out in the open dialog, and dismissing it leaves the one before"({ open }) {
    const page = await open("overview");
    await change(page);
    await page.evaluate(() => {
      window.spoken = [];
      new MutationObserver((changes) => {
        for (const { target } of changes)
          if (target.parentElement?.closest("dialog[open]") && target.matches?.("[aria-live]"))
            window.spoken.push(target.textContent);
      }).observe(document.body, { childList: true, subtree: true });
    });
    // Someone else writes the same setting while the page holds its copy.
    const refused = async (value) => {
      await configure(page, [{ op: "set", path: "observability/logs/request-log", value }]);
      const write = page.waitForResponse((r) => r.status() >= 400);
      await page.getByRole("button", { name: "Save 1 change" }).click();
      await write;
    };
    await page.getByRole("button", { name: "Save changes" }).click();
    await refused(false);
    const toast = page.getByRole("region", { name: /toast|notification/i });
    await toast.getByText(/changed on the server/i).waitFor();
    await until(
      () => page.evaluate(() => window.spoken.some((text) => /changed on the server/i.test(text))),
      "the toast read out in the dialog",
    );
    await refused(true);
    await until(
      () => page.evaluate(() => window.spoken.filter(Boolean).length > 1),
      "the second toast",
    );
    await toast.getByRole("button", { name: "Dismiss notification" }).click();
    // Longer than the region waits before it leaves the top layer.
    await page.waitForTimeout(1500);
    assert.ok(await toast.getByText(/changed on the server/i).isVisible());
    assert.ok(await toast.evaluate((e) => e.matches(":popover-open")), "the toast is behind the dialog");
  },
};

settingsFlows["an alpha version links to the releases page in place of the update check"].mock = [
  "--accounts",
  "0",
  "--version",
  "cooker-0.1.0-alpha.3",
];

for (const [name, release] of [
  ["an update check that finds a newer release says so and links to it", "v1.3.0"],
  ["an update check says that it failed, or that there is no newer release", "v1.2.3"],
])
  settingsFlows[name].mock = ["--accounts", "0", "--version", "cooker-1.2.3", "--release", release];
