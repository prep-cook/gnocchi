// The flows of flows-check.mjs on a Codex account's credits and usage resets. The mock's cases are in
// tools/mock/codexCredits.mjs.
import assert from "node:assert/strict";
import { card, rowsOf } from "./flows-accounts.mjs";
import { dialog, refusal, shows, until, writes } from "./flows-kit.mjs";

export const button = (scope, name) => scope.getByRole("button", { name, exact: true });
export const isOff = async (locator) => (await locator.getAttribute("aria-disabled")) === "true";
export const closed = (page) => page.locator("dialog[open]").waitFor({ state: "detached" });

/** The page with the details of `name` open, and its row. */
export async function details(open, name, options, provider = "Codex") {
  const page = await open(`accounts?q=${encodeURIComponent(name)}`, options);
  const row = rowsOf(card(page, provider)).filter({ hasText: name });
  await row.getByRole("link", { name }).click();
  await page.getByRole("heading", { level: 3, name }).waitFor();
  return { page, row };
}

/** The same after a quota check, with how often it asked for each part. */
async function checked(open, name, options) {
  const found = await details(open, name, options);
  const sent = writes(found.page);
  await button(found.page, "Check quota").click();
  await button(found.page, "Credits after the limit").waitFor();
  return { ...found, parts: partsOf(sent) };
}

/** The provider requests among `sent` whose address ends in `end`. */
export const asked = (sent, end) =>
  sent
    .filter(({ line }) => line === "POST /admin/v0/probes")
    .map(({ body }) => JSON.parse(body))
    .filter(({ url }) => url.endsWith(end));
const LIST = "/rate-limit-reset-credits";
/** How often `sent` asks for the usage, the subscription and the list of resets. */
const partsOf = (sent) => {
  const paths = asked(sent, "").map(({ url }) => new URL(url).pathname);
  return ["/wham/usage", "/subscriptions", LIST].map(
    (end) => paths.filter((path) => path.endsWith(end)).length,
  );
};
const consumed = (sent) => asked(sent, "/consume").map(({ data }) => JSON.parse(data));

/** Opens the reset question of `name`, whose button is `Reset usage`. */
export async function askReset(page, name) {
  await button(page, "Reset usage").click();
  const title = `Reset the usage of ${name}?`;
  await dialog(page).getByRole("heading", { name: title }).waitFor();
  return dialog(page);
}

const cancelHasFocus = (question) =>
  until(
    () => button(question, "Cancel").evaluate((e) => e === document.activeElement),
    "the focus on Cancel",
  );

/** Has the provider list what `change` makes of its resets from now on. */
const relist = (page, change) =>
  page.route("**/admin/v0/probes", async (route) => {
    if (!JSON.parse(route.request().postData()).url.endsWith(LIST)) return route.fallback();
    const response = await route.fetch();
    const probe = await response.json();
    const body = JSON.stringify({ credits: change(JSON.parse(probe.body).credits) });
    await route.fulfill({ response, json: { ...probe, body } });
  });

export const creditFlows = {
  async "an account past its limit says that it uses credits, in its row and its details"({ open }) {
    const name = "dev-primary@studio.example";
    const { page, row } = await details(open, name);
    const sent = writes(page);
    assert.ok(await isOff(button(page, "Reset usage (check quota first)")));
    assert.equal(await page.getByText("Usage resets", { exact: true }).count(), 0);
    assert.deepEqual(sent, [], "asked without a press");

    await button(page, "Check quota").click();
    await shows(page, "4,555.63");
    await shows(page, "The limit is used up. Requests now use credits.");
    assert.ok(await isOff(button(page, "Reset usage (none available)")));
    assert.deepEqual(partsOf(sent), [1, 1, 0], "the list is asked for only where there are resets");
    // Beside the details the row is a phone's.
    await row.getByText("+credits", { exact: true }).waitFor();
    await button(page, "Close details").click();
    await row.getByText("Using credits", { exact: true }).waitFor();
  },

  async "credits without a limit are named so, and stay out of the row before the limit"({ open }) {
    const { page, row } = await checked(open, "docs-bot@studio.example");
    await page.getByText("Unlimited", { exact: true }).waitFor();
    await row.getByText("49%", { exact: true }).waitFor();
  },

  async "one press uses one reset, ends the cooldown and checks the quota again"({ open }) {
    const name = "jonas.k@workshop.example";
    const { page, row } = await checked(open, name);
    await row.getByText(/^Back in /).waitFor();
    const sent = writes(page);
    const question = await askReset(page, name);
    await question.getByText(/uses up the reset that expires .+ cannot be undone/).waitFor();
    await cancelHasFocus(question);
    await button(question, "Reset usage").click();
    await closed(page);
    await page.getByText("Usage reset", { exact: true }).first().waitFor();
    await button(page, "Reset usage (none available)").waitFor();
    await row.getByText(/^Ready/).waitFor();
    await row.getByText("100%", { exact: true }).waitFor();
    assert.equal(consumed(sent).length, 1);
    assert.deepEqual(
      sent.map(({ line }) => line.replace(/credentials\/[^/]+/, "credentials/*")),
      [
        // The list as the question opens, then the reset.
        "POST /admin/v0/probes",
        "POST /admin/v0/probes",
        "POST /admin/v0/credentials/*/cooldown/reset",
        // The usage and the subscription.
        "POST /admin/v0/probes",
        "POST /admin/v0/probes",
      ],
    );
    assert.deepEqual(partsOf(sent), [1, 1, 1]);
  },

  async "a cooldown that stays does not read as a failed reset"({ open }) {
    const name = "jonas.k@workshop.example";
    const { page, row } = await checked(open, name);
    await page.route("**/cooldown/reset", (route) =>
      route.fulfill(refusal(500, "internal", "The disk is full.")),
    );
    await button(await askReset(page, name), "Reset usage").click();
    await shows(page, /^The usage was reset, but the server's cooldown .*The disk is full/);
    await button(page, "Reset usage (none available)").waitFor();
    // Only the check after the reset tells the new percent.
    await row.getByText("100%", { exact: true }).waitFor();
  },

  async "of several resets the first to expire is used where none is chosen"({ open }) {
    const name = "amelie@studio.example";
    const { page, parts } = await checked(open, name);
    assert.deepEqual(parts, [1, 1, 1]);
    const sent = writes(page);
    const question = await askReset(page, name);
    await question.getByRole("combobox", { name: "Reset to use" }).waitFor();
    await cancelHasFocus(question);
    await button(question, "Reset usage").click();
    await closed(page);
    await shows(page, /^2 available, next expires /);
    // The mock lists the one of 21 days, the one of 6 and the one without an end, in this order.
    assert.deepEqual(
      consumed(sent).map(({ credit_id }) => credit_id.slice(-2)),
      ["-2"],
    );
  },

  async "a reset that expired since the check is not offered"({ open }) {
    const name = "amelie@studio.example";
    const { page } = await checked(open, name);
    const expires_at = new Date(Date.now() - 1_000).toISOString();
    await relist(page, ([late, soon]) => [late, { ...soon, expires_at }]);
    const sent = writes(page);
    const question = await askReset(page, name);
    // One is left of the three that the check counted, so there is nothing to choose.
    await question.getByText(/uses up the reset that expires .+ cannot be undone/).waitFor();
    assert.equal(await question.getByRole("combobox").count(), 0);
    await button(question, "Reset usage").click();
    await closed(page);
    assert.match(consumed(sent)[0].credit_id, /-1$/);
  },

  async "a list that is empty by now only says so, and switches the action off"({ open }) {
    const name = "jonas.k@workshop.example";
    const { page } = await checked(open, name);
    await relist(page, () => []);
    const lost = refusal(500, "internal", "The disk is full.");
    await page.route("**/admin/v0/probes", (route) => route.fulfill(lost), { times: 1 });
    const question = await askReset(page, name);
    // One that could not be read can be read again.
    await question.getByText(/^The available resets could not be read/).waitFor();
    await button(question, "Retry").click();
    await question.getByText("No usage reset is available.", { exact: true }).waitFor();
    for (const label of ["Retry", "Reset usage", "Cancel"])
      assert.equal(await button(question, label).count(), 0, label);
    // The other one is the cross.
    await button(question, "Close").last().click();
    await closed(page);
    assert.ok(await isOff(button(page, "Reset usage (none available)")));
  },

  async "a reset granted since the check gives a choice"({ open }) {
    const name = "jonas.k@workshop.example";
    const { page } = await checked(open, name);
    await relist(page, ([one]) => [one, { ...one, id: "granted since", expires_at: null }]);
    const question = await askReset(page, name);
    const choice = question.getByRole("combobox", { name: "Reset to use" });
    await choice.waitFor();
    await cancelHasFocus(question);
    await choice.click();
    await page.getByRole("option", { name: "No expiry date" }).waitFor();
    assert.equal(await page.getByRole("option").count(), 2);
  },

  async "of several resets another than the first to expire can be chosen"({ open }) {
    const name = "amelie@studio.example";
    const { page } = await checked(open, name);
    await shows(page, /^3 available, next expires /);
    const sent = writes(page);
    const question = await askReset(page, name);
    const choice = question.getByRole("combobox", { name: "Reset to use" });
    await choice.filter({ hasText: /^Expires / }).waitFor();
    await choice.click();
    const options = page.getByRole("option");
    await options.nth(2).waitFor();
    assert.equal(await options.count(), 3);
    await page.getByRole("option", { name: "No expiry date" }).click();
    await button(question, "Reset usage").click();
    await shows(page, /^2 available, next expires /);
    assert.match(consumed(sent)[0].credit_id, /-3$/);

    // Nothing is used by now, so the next one is not spent.
    await button(await askReset(page, name), "Reset usage").click();
    await shows(page, "There is no used limit to reset. No reset was used.");
    await shows(page, /^2 available, next expires /);
  },

  async "a reset whose answer was lost is the same request at the next press, not while Enter is held"({
    open,
  }) {
    const name = "tomas@workshop.example";
    const { page } = await checked(open, name);
    const sent = writes(page);
    const question = await askReset(page, name);
    await button(question, "Reset usage").focus();
    await page.keyboard.down("Enter");
    const unclear = question.getByText(/^It is not known whether the reset was carried out/);
    await unclear.waitFor();
    // Still held down, the key repeats on what has become Retry. The library's button drops that.
    await until(async () => !(await isOff(button(question, "Retry"))), "Retry to be ready");
    await button(question, "Retry").focus();
    for (let i = 0; i < 6; i++) {
      await page.keyboard.down("Enter");
      await page.waitForTimeout(50);
    }
    await page.keyboard.up("Enter");
    assert.equal(consumed(sent).length, 1, "the held key tried again");
    await button(question, "Retry").click();
    await closed(page);
    await page.getByText("Usage reset", { exact: true }).first().waitFor();
    const [first, second, ...more] = consumed(sent);
    assert.deepEqual(second, first);
    assert.equal(more.length, 0);
  },

  async "a reset whose answer was lost outlasts a closed dialog and a check"({ open }) {
    const name = "tomas@workshop.example";
    const { page } = await checked(open, name, { prepare: (p) => p.clock.install() });
    const sent = writes(page);
    const question = await askReset(page, name);
    await button(question, "Reset usage").click();
    const unclear = question.getByText(/^It is not known whether the reset was carried out/);
    await unclear.waitFor();
    await button(question, "Cancel").click();
    await closed(page);

    // The check, which has to wait 2 minutes, finds that none is left.
    await page.clock.fastForward(121_000);
    await button(page, "Check quota").click();
    await page.getByText(/^1 available/).waitFor({ state: "detached" });

    await button(page, "Reset usage").click();
    await unclear.waitFor();
    const before = sent.length;
    await button(question, "Retry").click();
    await closed(page);
    await page.getByText("Usage reset", { exact: true }).first().waitFor();
    await button(page, "Reset usage (none available)").waitFor();
    const [first, second, ...more] = consumed(sent);
    assert.deepEqual(second, first);
    assert.equal(more.length, 0);
    // The check asks for the usage and the subscription.
    await until(() => sent.length === before + 4, "the reset, the cooldown and the check");
    assert.match(sent[before + 1].line, /cooldown\/reset$/);
    assert.equal(asked(sent.slice(before), "/wham/usage").length, 1);
  },

  async "the credit setting stands as confirmed, and is unknown before"({ open }) {
    const { page } = await checked(open, "dev-primary@studio.example");
    const sent = writes(page);
    await shows(page, "Current setting not known");
    await button(page, "Credits after the limit").click();
    await button(dialog(page), "Don't allow").click();
    await closed(page);
    await shows(page, /^Not allowed, confirmed /);
    // Its requests stop at the limit from here on.
    const inUse = page.getByText("The limit is used up. Requests now use credits.");
    await inUse.waitFor({ state: "detached" });
    await button(page, "Credits after the limit").click();
    await button(dialog(page), "Allow").click();
    await closed(page);
    await shows(page, /^Allowed, confirmed /);
    await inUse.waitFor();
    assert.deepEqual(
      sent.map(({ body }) => JSON.parse(body).url.split("&")[1]),
      ["value=false", "value=true"],
    );
  },

  async "an account without the credit setting says so and stays unknown"({ open }) {
    const { page } = await checked(open, "contractor-b@partner.example");
    assert.ok(await isOff(button(page, "Reset usage (not reported by the provider)")));
    await button(page, "Credits after the limit").click();
    await button(dialog(page), "Allow").click();
    await shows(page, "The provider does not offer this for the account (HTTP 404).");
    await button(dialog(page), "Cancel").click();
    await closed(page);
    await shows(page, "Current setting not known");
  },

  async "phone: the row's menu has the reset, with the reason it waits"({ open }) {
    const name = "dev-primary@studio.example";
    const page = await open(`accounts?q=${encodeURIComponent(name)}`, { phone: true });
    const row = rowsOf(card(page, "Codex")).filter({ hasText: name });
    const menu = row.getByRole("button", { name: `Actions for ${name}` });
    await menu.click();
    const item = (label) => page.getByRole("menuitem", { name: label, exact: true });
    assert.ok(await isOff(item("Reset usage (check quota first)")));
    await item("Check quota").click();
    // The words end where the percent does, so the cell cuts at their start what does not fit.
    const isCut = await row.getByText("+credits", { exact: true }).evaluate((words) => {
      const cell = words.closest("td");
      return words.getBoundingClientRect().left < cell.getBoundingClientRect().left;
    });
    assert.equal(isCut, false, "the words are cut");
    await menu.click();
    assert.ok(await isOff(item("Reset usage (none available)")));
  },
};
for (const flow of Object.values(creditFlows)) flow.mock = ["--scenario", "cases"];
