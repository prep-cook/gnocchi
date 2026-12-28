// The flows of flows-check.mjs on a client key's limits and its switch.
import assert from "node:assert/strict";
import { configure, dashboard, dialog, rows, shows, until, writes } from "./flows-kit.mjs";

const gone = (page) => page.locator("dialog[open]").waitFor({ state: "detached" });
/** The field alone: a group around it has the same name. */
const field = (page, label) =>
  dialog(page).getByLabel(label, { exact: true }).and(page.locator("input"));
/** The first operation of the `i`-th write. */
const operation = (sent, i) => JSON.parse(sent[i].body).ops[0];

async function choose(page, selector, option) {
  await dialog(page).getByRole("combobox", { name: selector }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

/** Types a number into a field of the dialog and leaves the field, which takes the number. */
async function typeNumber(page, label, text) {
  // Focus swaps in the text without separators, so select it as a person does, and then type.
  await field(page, label).focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(text);
  await field(page, label).press("Tab");
}

const typeLimit = async (page, count, unit) => {
  await typeNumber(page, "Usage limit", count);
  await choose(page, "Usage limit: unit", unit);
  // Another unit leaves the number as it was typed.
  assert.equal(await field(page, "Usage limit").inputValue(), count);
};
const countBy = (page, kind) =>
  dialog(page).getByRole("radio", { name: kind, exact: true }).click();
const atOnce = "Concurrency limit";
const perMinute = "Rate limit";

const modelField = (page) => dialog(page).getByRole("combobox", { name: "Allowed models" });
const offered = (page) => page.getByRole("option").filter({ visible: true });

/** Types a name into the model field and takes it with Enter, then leaves the field. */
async function typeModel(page, name) {
  await modelField(page).fill(name);
  // Enter takes the list's first entry, which is what was typed.
  const typed = page.getByRole("option", { name: `Use “${name}”`, exact: true });
  await offered(page).first().and(typed).waitFor();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
}

/** Takes a served name from the list that a part of it brings up. */
async function pickModel(page, part, name) {
  await modelField(page).fill(part);
  await page.getByRole("option", { name, exact: true }).click();
  await page.keyboard.press("Tab");
}

export const keyFlows = {
  async "a client key's limit is set while it is added, and changed after"({ open }) {
    const page = await open("clients");
    await rows(page).first().waitFor();
    await page.getByRole("button", { name: "Add key" }).click();
    const sent = writes(page);
    await dialog(page).getByRole("textbox", { name: "Name" }).fill("flow limit");
    // An empty limit starts at millions.
    await typeNumber(page, "Usage limit", "1.5");
    await choose(page, "Resets", "Monthly");
    await choose(page, "Expires", "in 30 days");
    await dialog(page).getByRole("button", { name: "Add and copy" }).click();
    await gone(page);
    const row = rows(page).filter({ hasText: "flow limit" });
    await row.getByText("0 of 1.5M tokens").waitFor();
    await row.getByText("in 30 days").waitFor();
    const added = operation(sent, 0).spec;
    assert.deepEqual(added.limit, { tokens: 1_500_000, reset: "month" });
    assert.ok(Date.parse(added["expires-at"]) > Date.now());

    await row.getByRole("button", { name: /^Edit: flow limit/ }).click();
    assert.equal(await field(page, "Usage limit").inputValue(), "1.5");
    await typeLimit(page, "2", "K");
    sent.length = 0;
    await dialog(page).getByRole("button", { name: "Save" }).click();
    await gone(page);
    await row.getByText("0 of 2K tokens").waitFor();
    const changed = operation(sent, 0);
    assert.deepEqual(changed.spec.limit, { tokens: 2000, reset: "month" });
    assert.equal(changed.spec["expires-at"], added["expires-at"]);
    assert.ok(changed.if_rev > 0);

    // When the count starts anew: in the tooltip of the used tokens, and in the edit dialog.
    await row.getByText("0 of 2K tokens").hover();
    await page.getByRole("tooltip").filter({ hasText: "Resets on ", visible: true }).waitFor();
    await row.getByRole("button", { name: /^Edit: flow limit/ }).click();
    const anew = dialog(page).getByText(/^Resets on /);
    await anew.waitFor();
    // A key without a limit has no count to start anew.
    await dialog(page)
      .getByRole("button", { name: /clear/i })
      .first()
      .click();
    await anew.waitFor({ state: "detached" });
  },

  async "a client key's limit counts money, then tokens, and is removed"({ open }) {
    const page = await open("clients");
    await rows(page).first().waitFor();
    await rows(page).getByText("$3.20 / $10").waitFor();
    await page.getByRole("button", { name: "Add key" }).click();
    const sent = writes(page);
    await dialog(page).getByRole("textbox", { name: "Name" }).fill("flow money");
    await typeNumber(page, "Usage limit", "3");
    await countBy(page, "Cost");
    assert.equal(await field(page, "Usage limit").inputValue(), "");
    const add = dialog(page).getByRole("button", { name: "Add and copy" });
    for (const wrong of ["0", "-1", "2.0000001"]) {
      await typeNumber(page, "Usage limit", wrong);
      await add.click();
      await shows(page, /^Enter more than 0 and at most 1,000,000/);
    }
    assert.deepEqual(sent, []);
    await typeNumber(page, "Usage limit", "2.5");
    // Each kind keeps what was typed while the dialog is open.
    await countBy(page, "Tokens");
    assert.equal(await field(page, "Usage limit").inputValue(), "3");
    await countBy(page, "Cost");
    assert.equal(await field(page, "Usage limit").inputValue(), "2.5");
    await choose(page, "Resets", "Monthly");
    await add.click();
    await gone(page);
    const row = rows(page).filter({ hasText: "flow money" });
    await row.getByText("$0.00 / $2.50").waitFor();
    assert.deepEqual(operation(sent, 0).spec.limit, { usd: 2.5, reset: "month" });

    const edit = row.getByRole("button", { name: /^Edit: flow money/ });
    const save = dialog(page).getByRole("button", { name: "Save" });
    const anew = dialog(page).getByText("Saving restarts the count at 0.");
    await edit.click();
    assert.equal(await field(page, "Usage limit").inputValue(), "2.5");
    await dialog(page).getByText(/^Resets on /).waitFor();
    await countBy(page, "Tokens");
    await typeLimit(page, "2", "K");
    await anew.waitFor();
    await save.click();
    await gone(page);
    await row.getByText("0 of 2K tokens").waitFor();
    assert.deepEqual(operation(sent, 1).spec.limit, { tokens: 2000, reset: "month" });

    await edit.click();
    await choose(page, "Resets", "Daily");
    await anew.waitFor();
    await dialog(page).getByRole("button", { name: "Clear Usage limit" }).click();
    await anew.waitFor({ state: "detached" });
    await save.click();
    await gone(page);
    await row.getByText("No limit", { exact: true }).waitFor();
    assert.equal("limit" in operation(sent, 2).spec, false);
  },

  async "text that is no number is refused at its field, and not saved as no limit"({ open }) {
    const page = await open("clients");
    await rows(page).first().waitFor();
    await page.getByRole("button", { name: "Add key" }).click();
    const sent = writes(page);
    await dialog(page).getByRole("textbox", { name: "Name" }).fill("flow typo");
    const message = dialog(page).getByText("Enter a number.").filter({ visible: true });
    const refused = async (label, button) => {
      await typeNumber(page, label, "abc");
      await dialog(page).getByRole("button", { name: button }).click();
      await message.first().waitFor();
      const isFocused = () => field(page, label).evaluate((e) => e === document.activeElement);
      await until(isFocused, `the focus on ${label}`);
      assert.deepEqual(sent, []);
    };
    await refused("Usage limit", "Add and copy");
    // The text goes with its field, and so does the complaint.
    await countBy(page, "Cost");
    await message.first().waitFor({ state: "detached" });
    await refused("Usage limit", "Add and copy");
    await typeNumber(page, "Usage limit", "2");
    for (const label of [atOnce, perMinute]) {
      await refused(label, "Add and copy");
      await typeNumber(page, label, "3");
      await message.first().waitFor({ state: "detached" });
    }
    await dialog(page).getByRole("button", { name: "Add and copy" }).click();
    await gone(page);
    const added = operation(sent, 0).spec;
    assert.deepEqual(added.limit, { usd: 2, reset: "never" });
    assert.equal(added["max-concurrent-requests"], 3);
    assert.equal(added["requests-per-minute"], 3);

    const row = rows(page).filter({ hasText: "flow typo" });
    await row.getByRole("button", { name: /^Edit: flow typo/ }).click();
    sent.length = 0;
    await refused("Usage limit", "Save");
    await countBy(page, "Tokens");
    await refused("Usage limit", "Save");
    await countBy(page, "Cost");
    assert.equal(await field(page, "Usage limit").inputValue(), "2");
    await refused(perMinute, "Save");
    await dialog(page).getByRole("button", { name: `Clear ${perMinute}` }).click();
    await dialog(page).getByRole("button", { name: "Save" }).click();
    await gone(page);
    const changed = operation(sent, 0).spec;
    assert.deepEqual(changed.limit, added.limit);
    assert.equal("requests-per-minute" in changed, false);
  },

  async "the unit of a token limit stays as chosen while the limit counts money"({ open }) {
    const page = await open("clients");
    await rows(page).first().waitFor();
    await page.getByRole("button", { name: "Add key" }).click();
    const sent = writes(page);
    await dialog(page).getByRole("textbox", { name: "Name" }).fill("flow unit");
    const unit = dialog(page).getByRole("combobox", { name: "Usage limit: unit" });
    const thereAndBack = async () => {
      await countBy(page, "Cost");
      await unit.waitFor({ state: "detached" });
      await countBy(page, "Tokens");
      assert.equal(await unit.textContent(), "Token");
    };
    await choose(page, "Usage limit: unit", "Token");
    await thereAndBack();
    await typeNumber(page, "Usage limit", "1500");
    await thereAndBack();
    assert.equal(await field(page, "Usage limit").inputValue(), "1,500");
    await dialog(page).getByRole("button", { name: "Add and copy" }).click();
    await gone(page);
    assert.deepEqual(operation(sent, 0).spec.limit, { tokens: 1500, reset: "never" });
  },

  async "a client key's models and request limits are set, changed and cleared"({ open }) {
    const page = await open("clients");
    await rows(page).first().waitFor();
    await page.getByRole("button", { name: "Add key" }).click();
    const sent = writes(page);
    await dialog(page).getByRole("textbox", { name: "Name" }).fill("flow policy");
    await typeModel(page, "claude-*");
    // The same name in another casing is kept once, and Enter takes no other name in its place.
    await modelField(page).fill("Claude-*");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await pickModel(page, "sonnet", "claude-sonnet-4-5");
    await typeNumber(page, atOnce, "0");
    await typeNumber(page, perMinute, "30");
    await dialog(page).getByRole("button", { name: "Add and copy" }).click();
    await shows(page, /max-concurrent-requests must be a positive integer/);
    assert.equal(await page.locator("dialog[open]").count(), 1);
    await typeNumber(page, atOnce, "2");
    sent.length = 0;
    await dialog(page).getByRole("button", { name: "Add and copy" }).click();
    await gone(page);
    const added = operation(sent, 0).spec;
    assert.deepEqual(added.models, ["claude-*", "claude-sonnet-4-5"]);
    assert.equal(added["max-concurrent-requests"], 2);
    assert.equal(added["requests-per-minute"], 30);

    const row = rows(page).filter({ hasText: "flow policy" });
    await row.getByText("No limit", { exact: true }).hover();
    await page.getByRole("tooltip").filter({ hasText: `${atOnce}: 2 requests`, visible: true }).waitFor();

    const edit = row.getByRole("button", { name: /^Edit: flow policy/ });
    await edit.click();
    await dialog(page).getByRole("button", { name: "Remove claude-*", exact: true }).click();
    await typeModel(page, "my-model");
    await typeNumber(page, atOnce, "8");
    await dialog(page).getByRole("button", { name: `Clear ${perMinute}` }).click();
    sent.length = 0;
    await dialog(page).getByRole("button", { name: "Save" }).click();
    await gone(page);
    const changed = operation(sent, 0).spec;
    assert.deepEqual(changed.models, ["claude-sonnet-4-5", "my-model"]);
    assert.equal(changed["max-concurrent-requests"], 8);
    assert.equal("requests-per-minute" in changed, false);

    await edit.click();
    for (const model of changed.models)
      await dialog(page).getByRole("button", { name: `Remove ${model}`, exact: true }).click();
    // Closes the list that the model field may have opened over the fields below.
    await page.keyboard.press("Tab");
    await dialog(page).getByRole("button", { name: `Clear ${atOnce}` }).click();
    sent.length = 0;
    await dialog(page).getByRole("button", { name: "Save" }).click();
    await gone(page);
    const cleared = operation(sent, 0).spec;
    for (const member of ["models", "max-concurrent-requests", "requests-per-minute"])
      assert.equal(member in cleared, false, `${member} is still written`);
  },

  async "the served models are read once the field is used, and a pasted list is taken apart"({
    open,
  }) {
    const page = await open("clients");
    await rows(page).first().waitFor();
    const read = [];
    page.on("request", (r) => {
      if (r.url().includes("/models/definitions")) read.push(r.url());
    });
    await page.getByRole("button", { name: "Add key" }).click();
    await dialog(page).getByRole("textbox", { name: "Name" }).fill("flow paste");
    await page.waitForLoadState("networkidle");
    assert.deepEqual(read, []);
    // The list opens by itself with the names it had to read first.
    await modelField(page).focus();
    await offered(page).first().waitFor();
    assert.ok(read.length > 0, "no catalog was read");
    await modelField(page).evaluate((input) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData("text", "paste-one\r\npaste-two, paste-three\n");
      input.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
    });
    await page.keyboard.press("Tab");
    const sent = writes(page);
    await dialog(page).getByRole("button", { name: "Add and copy" }).click();
    await gone(page);
    assert.deepEqual(operation(sent, 0).spec.models, ["paste-one", "paste-two", "paste-three"]);
  },

  async "the request limits share a row, and a model typed without Enter counts"({ open }) {
    for (const phone of [false, true]) {
      const page = await open("clients", { phone });
      await rows(page).first().waitFor();
      await page.getByRole("button", { name: "Add key" }).click();
      // Read at one moment: the dialog still moves while it opens.
      const boxes = [atOnce, perMinute].map((label) => field(page, label).elementHandle());
      const [first, second] = await page.evaluate(
        (fields) => fields.map((one) => one.getBoundingClientRect().y),
        await Promise.all(boxes),
      );
      assert.equal(second, first, `phone: ${phone}`);

      await modelField(page).fill("only-this");
      await page.keyboard.press("Tab");
      const sent = writes(page);
      await dialog(page).getByRole("button", { name: "Add and copy" }).click();
      await gone(page);
      assert.deepEqual(operation(sent, 0).spec.models, ["only-this"]);
    }
  },

  async "a client key's limit is saved with the period the form starts with"({ open }) {
    const page = await open("clients");
    await rows(page).first().waitFor();
    await page.getByRole("button", { name: "Add key" }).click();
    const sent = writes(page);
    await dialog(page).getByRole("textbox", { name: "Name" }).fill("flow forever");
    // Part of a token is refused at the field, not rounded.
    await typeLimit(page, "1.5", "Token");
    await dialog(page).getByRole("button", { name: "Add and copy" }).click();
    await shows(page, /tokens must be a positive integer/);
    sent.length = 0;
    await typeLimit(page, "3", "K");
    await dialog(page).getByRole("button", { name: "Add and copy" }).click();
    await gone(page);
    await rows(page).filter({ hasText: "flow forever" }).getByText("0 of 3K tokens").waitFor();
    assert.deepEqual(operation(sent, 0).spec.limit, { tokens: 3000, reset: "never" });
  },

  async "a key shown in full is copied by a press on it, without reading it again"({ open }) {
    for (const phone of [false, true]) {
      const page = await open("clients", { phone });
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
      const row = rows(page).first();
      if (phone) {
        await row.getByRole("button", { name: /^Actions for / }).click();
        await page.getByRole("menuitem", { name: "Show", exact: true }).click();
      } else await row.getByRole("button", { name: /^Show: / }).click();
      const key = row.getByRole("button", { name: /^Copy the key of / });
      const full = await key.textContent();
      assert.match(full, /^sk-[^…]+$/);

      const read = [];
      page.on("request", (request) => {
        if (request.url().includes("/resources/client-key/")) read.push(request.url());
      });
      const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
      const presses = [
        () => (phone ? key.tap() : key.click()),
        () => key.press("Enter"),
        () => key.press("Space"),
      ];
      for (const press of presses) {
        await page.evaluate(() => navigator.clipboard.writeText("before"));
        await press();
        await until(async () => (await clipboard()) === full, "the key in the clipboard");
        await shows(page, "Copied.");
      }
      assert.deepEqual(read, []);
      assert.equal(await page.getByRole("menuitem").filter({ visible: true }).count(), 0);
    }
  },

  async "a client key is switched off and on again"({ open }) {
    const page = await open("clients");
    const row = rows(page).first();
    const toggle = row.getByRole("switch", { name: /^Enable / });
    const sent = writes(page);
    await toggle.click();
    await row.getByText("Off", { exact: true }).waitFor();
    assert.equal(operation(sent, 0).spec.disabled, true);
    await toggle.click();
    await row.getByText("Usable", { exact: true }).waitFor();
    await until(() => sent.length === 2, "the second write");
    assert.equal("disabled" in operation(sent, 1).spec, false);
    // The switch writes the whole spec, so the limit and the expiry have to be in it.
    for (const i of [0, 1]) {
      const { spec } = operation(sent, i);
      assert.deepEqual(spec.limit, { tokens: 5_000_000, reset: "month" });
      assert.ok(spec["expires-at"], "the expiry was dropped");
    }
  },

  async "a key switched off elsewhere stays off when its open form is saved again"({ open }) {
    const page = await open("clients");
    const row = rows(page).first();
    await row.getByRole("button", { name: /^Edit: / }).click();
    await typeNumber(page, perMinute, "7");
    // The page's poll of the usage would read the keys again and learn of the write below.
    await page.route("**/admin/v0/usage/client-keys", (route) => route.abort());
    const stored = await page.evaluate(async (headers) => {
      const answer = await fetch("/admin/v0/config/resources/client-key", { headers });
      return (await answer.json()).resources[0];
    }, await dashboard(page));
    const spec = { ...stored.spec, disabled: true };
    await configure(page, [{ op: "put", kind: "client-key", id: stored.id, spec }]);

    const sent = writes(page);
    const save = dialog(page).getByRole("button", { name: "Save" });
    await save.click();
    await shows(page, /Your change is kept/);
    // The row's words come from the usage, its switch from the key as it was read again.
    await row.getByRole("switch", { checked: false, includeHidden: true }).waitFor();
    await save.click();
    await gone(page);
    assert.equal(sent.length, 2);
    assert.deepEqual(operation(sent, 1).spec, { ...spec, "requests-per-minute": 7 });
  },

  async "a key changed elsewhere is shown as it is now before it can be revoked"({ open }) {
    const page = await open("clients");
    await rows(page).first().getByRole("button", { name: /^Revoke: / }).click();
    // The page's poll of the usage would read the keys again and learn of the write below.
    await page.route("**/admin/v0/usage/client-keys", (route) => route.abort());
    const stored = await page.evaluate(async (headers) => {
      const answer = await fetch("/admin/v0/config/resources/client-key", { headers });
      return (await answer.json()).resources[0];
    }, await dashboard(page));
    const put = { op: "put", kind: "client-key", id: stored.id, description: "renamed elsewhere" };
    await configure(page, [{ ...put, spec: { ...stored.spec, disabled: true } }]);

    const sent = writes(page);
    const revoke = dialog(page).getByRole("button", { name: "Revoke", exact: true });
    await revoke.click();
    await shows(page, /^Changed on the server/);
    await dialog(page).getByText(/^Revoke renamed elsewhere · /).first().waitFor();
    await revoke.click();
    await gone(page);
    assert.deepEqual(
      sent.map((_, i) => [operation(sent, i).op, operation(sent, i).if_rev > stored.rev]),
      [
        ["delete", false],
        ["delete", true],
      ],
    );
  },

  async "the only client key is turned off first, and revoked as a second step"({ open }) {
    const page = await open("clients");
    await shows(page, "No client keys");
    await page.getByRole("button", { name: "Add key" }).click();
    await dialog(page).getByRole("button", { name: "Add and copy" }).click();
    await gone(page);
    // The first key lets other computers in only after a restart.
    await shows(page, "Some changes apply after a server restart.");

    // As a client without a key: what the dialog warns of is what the server does for it.
    const models = () => page.evaluate(async () => (await fetch("/v1/models")).status);
    const row = rows(page).first();
    await row.getByRole("button", { name: /^Revoke: / }).click();
    await shows(page, /This is the only key/);
    const sent = writes(page);
    await dialog(page).getByRole("button", { name: "Turn off", exact: true }).click();
    await gone(page);
    await row.getByText("Off", { exact: true }).waitFor();
    assert.equal(operation(sent, 0).spec.disabled, true);
    assert.equal(await models(), 401);

    await row.getByRole("button", { name: /^Revoke: / }).click();
    await shows(page, /This is the only key/);
    assert.equal(await dialog(page).getByRole("button", { name: "Turn off" }).count(), 0);
    await dialog(page).getByRole("button", { name: "Revoke", exact: true }).click();
    await gone(page);
    await shows(page, "No client keys");
    assert.equal(await models(), 200);
  },

  async "a key that became the only one while the question was open stays until warned"({ open }) {
    const page = await open("clients");
    await shows(page, "No client keys");
    const sent = writes(page);
    for (const name of ["kept", "elsewhere"]) {
      await page.getByRole("button", { name: "Add key" }).click();
      await dialog(page).getByRole("textbox", { name: "Name" }).fill(name);
      await dialog(page).getByRole("button", { name: "Add and copy" }).click();
      await gone(page);
      await rows(page).filter({ hasText: name }).waitFor();
    }
    const other = operation(sent, 1).id;
    // The page's poll of the usage would read the keys again and learn of the write below.
    await page.route("**/admin/v0/usage/client-keys", (route) => route.abort());
    const row = rows(page).filter({ hasText: "kept" });
    await row.getByRole("button", { name: /^Revoke: / }).click();
    await dialog(page).getByRole("button", { name: "Revoke", exact: true }).waitFor();
    assert.equal(await page.getByText(/This is the only key/).count(), 0);
    await configure(page, [{ op: "delete", kind: "client-key", id: other }]);

    sent.length = 0;
    await dialog(page).getByRole("button", { name: "Revoke", exact: true }).click();
    await shows(page, /This is the only key/);
    assert.deepEqual(sent, []);
    await dialog(page).getByRole("button", { name: "Turn off", exact: true }).waitFor();
  },

  async "a refused value of a client key is shown at its field"({ open }) {
    const page = await open("clients");
    await rows(page).first().waitFor();
    const add = async (name) => {
      await page.getByRole("button", { name: "Add key" }).click();
      await dialog(page).getByRole("textbox", { name: "Name" }).fill(name);
      await dialog(page).getByRole("textbox", { name: "Key" }).fill("sk-flow-taken-0123456789");
      await dialog(page).getByRole("button", { name: "Add and copy" }).click();
    };
    await add("first");
    await gone(page);
    await add("second");
    await shows(page, "This key is already in the list.");
    assert.equal(await page.locator("dialog[open]").count(), 1);

    const refused = { code: "invalid_config", detail: "too many tokens", pointer: "/limit/tokens" };
    await page.route("**/admin/v0/config/apply", (route) =>
      route.fulfill({
        status: 422,
        contentType: "application/json",
        body: JSON.stringify({ errors: [refused] }),
      }),
    );
    await dialog(page).getByRole("textbox", { name: "Key" }).fill("sk-flow-other-0123456789");
    await typeLimit(page, "5", "B");
    await dialog(page).getByRole("button", { name: "Add and copy" }).click();
    // The visible message, not its copy in the screen reader's live region.
    const message = dialog(page)
      .getByText(/too many tokens/)
      .and(page.locator(':not([role="alert"], [role="alert"] *)'));
    await message.waitFor();
    // Under its own field, before the next one.
    const [at, limit, next] = await Promise.all(
      [message, field(page, "Usage limit"), dialog(page).getByRole("combobox", { name: "Resets" })]
        .map((locator) => locator.boundingBox()),
    );
    assert.ok(at.y > limit.y && at.y < next.y, "the refusal is not under the usage limit");
  },
};

for (const name of [
  "the only client key is turned off first, and revoked as a second step",
  "a key that became the only one while the question was open stays until warned",
])
  keyFlows[name].mock = ["--accounts", "0", "--keyless"];
