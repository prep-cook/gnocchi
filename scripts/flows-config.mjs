// The flows of flows-check.mjs that write the configuration from its pages: model rules, payload
// rules and client keys, and the wizard that hands a client key to a tool.
import assert from "node:assert/strict";
import { configure, dialog, rows, shows, until, writes } from "./flows-kit.mjs";

const gone = (page) => page.locator("dialog[open]").waitFor({ state: "detached" });
const rulesTab = async (page) => {
  await page.getByRole("button", { name: "Aliases and exclusions" }).click();
  await rows(page).first().waitFor();
};

const payloadRule = (name, value) => ({ models: [{ name }], params: { flow_value: value } });
const setOverrides = (page, value) =>
  configure(page, [{ op: "set", path: "requests/payload/override", value }]);
/** The payload rules, with one override for each of `names`. */
const payloadPage = async (open, names) => {
  const page = await open("models?view=payload");
  const overrides = names.map((name) => payloadRule(name, 1));
  await setOverrides(page, overrides);
  await page.reload();
  await rows(page).filter({ hasText: names[0] }).waitFor();
  return page;
};

export const configFlows = {
  async "an alias is added and undone from its toast, added again and removed after a question"({
    open,
  }) {
    const page = await open("models");
    // A name typed in full counts without a press in the list.
    await page.getByRole("button", { name: "Add alias", exact: true }).click();
    await dialog(page).getByRole("combobox", { name: "Model" }).fill("claude-opus-4-1");
    await dialog(page).getByRole("textbox", { name: "Alias" }).fill("flow-undone");
    await dialog(page).getByRole("button", { name: "Add", exact: true }).click();
    await gone(page);
    await rulesTab(page);
    const undone = rows(page).filter({ hasText: "flow-undone" });
    await undone.waitFor();
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await shows(page, "Change undone.");
    await undone.waitFor({ state: "detached" });

    await page.evaluate(() => (location.hash = "#models"));
    await page.getByRole("button", { name: "Add alias", exact: true }).click();
    await dialog(page).getByRole("combobox", { name: "Model" }).fill("opus-4-1");
    await page.getByRole("option", { name: "claude-opus-4-1", exact: true }).click();
    await dialog(page).getByRole("textbox", { name: "Alias" }).fill("flow-opus");
    await dialog(page).getByRole("button", { name: "Add", exact: true }).click();
    await gone(page);
    await rulesTab(page);
    const row = rows(page).filter({ hasText: "flow-opus" });
    await row.filter({ hasText: "claude-opus-4-1" }).waitFor();
    const sent = writes(page);
    await row.getByRole("button", { name: "Remove: flow-opus" }).click();
    await page.getByRole("alertdialog", { name: /flow-opus/ }).waitFor();
    assert.deepEqual(sent, []);
    await dialog(page).getByRole("button", { name: "Remove alias" }).click();
    await row.waitFor({ state: "detached" });
  },

  async "a served model and a typed pattern are excluded in one write"({ open }) {
    const page = await open("models");
    await page.getByRole("button", { name: "Exclude model" }).click();
    const model = dialog(page).getByRole("combobox", { name: "Model" });
    await model.fill("haiku");
    await page.getByRole("option", { name: "claude-haiku-4-5", exact: true }).click();
    // Typed without Enter: leaving the field takes it.
    await model.fill("flow-*");
    const sent = writes(page);
    await dialog(page).getByRole("button", { name: "Exclude", exact: true }).click();
    await gone(page);
    const applied = sent.filter((w) => w.line.endsWith("/config/apply"));
    assert.equal(applied.length, 1, sent.map((w) => w.line).join(", "));
    await rulesTab(page);
    for (const pattern of ["claude-haiku-4-5", "flow-*"])
      await rows(page)
        .filter({ hasText: pattern })
        .filter({ hasText: "Hidden and refused" })
        .waitFor();
  },

  async "a compatible group's model is found by search, under the group's name"({ open }) {
    const page = await open("models");
    await rows(page).first().waitFor();
    const search = page.getByRole("textbox", { name: "Search models" });
    // By the provider's name, which stands under the alias that clients ask for.
    await search.fill("vendor/lab-mini");
    const row = rows(page).filter({ hasText: "vendor/lab-mini-2026" });
    await row.getByText("lab-mini", { exact: true }).waitFor();
    await row.getByText("lab", { exact: true }).waitFor();
    await row.getByRole("link").click();
    await page.getByRole("heading", { level: 3, name: "lab-mini", exact: true }).waitFor();
    // The page's own button only: an alias rule does not apply to a group.
    assert.equal(await page.getByRole("button", { name: "Add alias" }).count(), 1);
    await search.fill("no such model");
    await shows(page, "No models match");
  },

  async "a payload rule is added and removed"({ open }) {
    const page = await open("models?view=payload");
    await rows(page).first().waitFor();
    const before = await rows(page).count();
    const sent = writes(page);
    /** Adds a rule on `path` and resolves with the models that were written for it. */
    const add = async (path, chooseModels) => {
      await page.getByRole("button", { name: "Add rule" }).click();
      await chooseModels?.();
      await dialog(page).getByRole("textbox", { name: "Field" }).fill(path);
      await dialog(page).getByRole("textbox", { name: "Value" }).fill("0.5");
      sent.length = 0;
      await dialog(page).getByRole("button", { name: "Add", exact: true }).click();
      await gone(page);
      const rules = JSON.parse(sent[0].body).ops.find((op) => op.path?.includes("payload")).value;
      return rules.find((rule) => path in rule.params).models;
    };
    // The one chosen model, and no "every model" beside it.
    const chosen = await add("flow_one", async () => {
      await dialog(page).getByRole("combobox", { name: "Models" }).fill("haiku");
      await page.getByRole("option", { name: "claude-haiku-4-5", exact: true }).click();
    });
    assert.deepEqual(chosen, [{ name: "claude-haiku-4-5" }]);
    assert.deepEqual(await add("flow_every"), [{ name: "*" }]);
    await rows(page).filter({ hasText: "flow_every" }).waitFor();
    assert.equal(await rows(page).count(), before + 2);

    const row = rows(page).filter({ hasText: "flow_one" });
    sent.length = 0;
    await row.getByRole("button", { name: "Remove rule: claude-haiku-4-5" }).click();
    await dialog(page).getByRole("heading", { name: "Remove this rule?" }).waitFor();
    assert.deepEqual(sent, []);
    await dialog(page).getByRole("button", { name: "Remove" }).click();
    await row.waitFor({ state: "detached" });
    assert.equal(await rows(page).count(), before + 1);
  },

  async "a payload rule is edited in its place, and moves when its action changes"({ open }) {
    const page = await open("models?view=payload");
    const kept = { name: "flow-b", protocol: "claude", "from-protocol": "openai", exist: ["user"] };
    const rule = (model, value) => ({ models: [model], params: { flow_value: value } });
    const others = [rule({ name: "flow-a" }, 1), rule({ name: "flow-c" }, 3)];
    const path = "requests/payload/override";
    const value = [others[0], rule(kept, { level: 2 }), others[1]];
    await configure(page, [{ op: "set", path, value }]);
    await page.reload();
    const sent = writes(page);
    /** Saves the form and resolves with the lists that were written, by their path. */
    const save = async () => {
      sent.length = 0;
      await dialog(page).getByRole("button", { name: "Save", exact: true }).click();
      await gone(page);
      const { ops } = JSON.parse(sent[0].body);
      return Object.fromEntries(ops.map((op) => [op.path, op.value]));
    };
    await rows(page).getByRole("link", { name: "flow-b" }).click();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await dialog(page).getByRole("heading", { name: "Edit rule" }).waitFor();
    const field = dialog(page).getByRole("textbox", { name: "Value" });
    assert.equal(await field.inputValue(), '{"level":2}');
    await field.fill("high");
    assert.deepEqual(await save(), { [path]: [others[0], rule(kept, "high"), others[1]] });
    await shows(page, "Rule saved.");

    await page.getByRole("button", { name: "Edit: flow-b" }).click();
    await dialog(page).getByRole("combobox", { name: "Action" }).click();
    await page.getByRole("option", { name: "Remove", exact: true }).click();
    assert.deepEqual(await save(), {
      [path]: others,
      "requests/payload/filter": [{ models: [kept], params: ["flow_value"] }],
    });
    await rows(page).last().filter({ hasText: "flow-b" }).waitFor();
  },

  async "a payload rule that changed since Edit opened is not written over"({ open }) {
    const page = await payloadPage(open, ["flow-a"]);
    const edit = page.getByRole("button", { name: "Edit: flow-a" });
    const field = dialog(page).getByRole("textbox", { name: "Value" });
    await edit.click();
    await field.fill("2");
    await setOverrides(page, [payloadRule("flow-a", 9)]);
    await dialog(page).getByRole("button", { name: "Save", exact: true }).click();
    await shows(page, /changed on the server/i);
    assert.equal(await field.inputValue(), "2");
    await dialog(page).getByRole("button", { name: "Cancel" }).click();
    await gone(page);
    // Read anew, so this is what the server holds.
    await page.reload();
    await edit.click();
    assert.equal(await field.inputValue(), "9");
  },

  async "Back under an open Edit does not turn it into the form of a new rule"({ open }) {
    const page = await payloadPage(open, ["flow-a"]);
    const title = (name) => dialog(page).getByRole("heading", { name }).waitFor();
    const cancel = async () => {
      await dialog(page).getByRole("button", { name: "Cancel" }).click();
      await gone(page);
    };
    await page.getByRole("button", { name: "Add rule" }).click();
    await title("Add rule");
    await cancel();
    await page.getByRole("button", { name: "Edit: flow-a" }).click();
    await title("Edit rule");
    await page.goBack();
    await until(() => page.url().includes("open=add"), "the address of the add form");
    await title("Edit rule");
    // What the address names comes after it, as an empty form.
    await dialog(page).getByRole("button", { name: "Cancel" }).click();
    await title("Add rule");
    assert.equal(await dialog(page).getByRole("textbox", { name: "Field" }).inputValue(), "");
    await cancel();
  },

  async "the details stay on their rule when another one changes its action"({ open }) {
    const page = await payloadPage(open, ["flow-a", "flow-b", "flow-c"]);
    const details = page.getByRole("heading", { name: "flow-b", exact: true });
    await rows(page).getByRole("link", { name: "flow-b" }).click();
    await details.waitFor();
    const move = async (name) => {
      await page.getByRole("button", { name: `Edit: ${name}` }).click();
      await dialog(page).getByRole("combobox", { name: "Action" }).click();
      await page.getByRole("option", { name: "Remove", exact: true }).click();
      await dialog(page).getByRole("button", { name: "Save", exact: true }).click();
      await gone(page);
    };
    await move("flow-a");
    await details.waitFor();
    await move("flow-b");
    await details.waitFor({ state: "detached" });
  },

  async "a client key is added and revoked; another is named, renamed and found by its name"({
    open,
  }) {
    const page = await open("clients");
    await rows(page).first().waitFor();
    // Without a name: ready to be copied, and revoked by its masked value.
    const before = await rows(page).count();
    await page.getByRole("button", { name: "Add key" }).click();
    const field = dialog(page).getByRole("textbox", { name: "Key" });
    assert.match(await field.inputValue(), /^sk-/);
    await dialog(page).getByRole("button", { name: "Add and copy" }).click();
    await gone(page);
    await until(async () => (await rows(page).count()) === before + 1, "the new key's row");
    await rows(page).last().getByRole("button", { name: /^Revoke: / }).click();
    const sent = writes(page);
    await dialog(page)
      .getByRole("heading", { name: /^Revoke …/ })
      .waitFor();
    await dialog(page).getByRole("button", { name: "Revoke" }).click();
    await until(async () => (await rows(page).count()) === before, "the key to leave");
    assert.equal(sent.length, 1, sent.map((w) => w.line).join(", "));

    await page.getByRole("button", { name: "Add key" }).click();
    sent.length = 0;
    const name = dialog(page).getByRole("textbox", { name: "Name" });
    const key = await field.inputValue();
    await name.fill(`laptop ${key}`);
    await dialog(page).getByRole("button", { name: "Add and copy" }).click();
    await shows(page, "A name cannot contain a key.");
    assert.deepEqual(sent, []);
    await name.fill("flow laptop");
    await dialog(page).getByRole("button", { name: "Add and copy" }).click();
    await gone(page);
    const row = rows(page).filter({ hasText: "flow laptop" });
    // The masked key stands beside the name.
    await row.filter({ hasText: "…" }).waitFor();
    await row.getByRole("button", { name: /^Edit: flow laptop/ }).click();
    sent.length = 0;
    // The key is not on the screen, and still no name may hold it.
    await name.fill(`my ${key}`);
    await dialog(page).getByRole("button", { name: "Save" }).click();
    await shows(page, "A name cannot contain a key.");
    assert.deepEqual(sent, []);
    await name.fill("flow desktop");
    await dialog(page).getByRole("button", { name: "Save" }).click();
    await gone(page);
    await rows(page).filter({ hasText: "flow desktop" }).waitFor();
    assert.equal(sent.length, 1, sent.map((w) => w.line).join(", "));
    const [op] = JSON.parse(sent[0].body).ops;
    assert.equal(op.description, "flow desktop");
    assert.ok(op.if_rev > 0);

    const search = page.getByRole("textbox", { name: "Search client keys" });
    await search.fill("desktop");
    await until(async () => (await rows(page).count()) === 1, "the one key of that name");
    await search.fill("no such key");
    await shows(page, "No keys match");
    await page.getByRole("button", { name: "Clear search", exact: true }).click();
    await until(async () => (await rows(page).count()) > 1, "every key again");

    // The wizard's one key choice: the keys to take when the address names one that is gone.
    await page.goto(new URL("#clients?open=use&key=gone", page.url()).href);
    await dialog(page)
      .getByText(/flow desktop · …/)
      .waitFor();
  },

  async "the tool wizard goes from a tool to a working connection"({ open }) {
    const page = await open("clients");
    const choose = async (tool) => {
      await page.getByRole("button", { name: "Set up a tool" }).first().click();
      await dialog(page).getByText(tool, { exact: true }).click();
      await dialog(page).getByRole("button", { name: "Continue" }).click();
    };
    // The settings name the model that the selector starts with: one of the tool's maker.
    const model = async (line) => {
      await dialog(page).getByRole("combobox", { name: "Model" }).waitFor();
      await dialog(page).getByText(line).first().waitFor();
    };
    await choose("Claude Code");
    await model(/ANTHROPIC_MODEL=claude-/);
    await page.keyboard.press("Escape");
    await gone(page);
    await choose("Codex CLI");
    await dialog(page).getByRole("button", { name: "Copy settings" }).waitFor();
    await model(/model = "gpt-/);
    await dialog(page).getByText(new URL(page.url()).host).first().waitFor();
    await dialog(page).getByRole("button", { name: "Continue" }).click();
    await shows(page, "Connection works");
    await dialog(page)
      .getByText(/This key can use \d+ models\./)
      .waitFor();
    await dialog(page).getByRole("button", { name: "Done" }).click();
    await gone(page);
    assert.equal(new URL(page.url()).hash, "#clients");
  },
};

// The hand-written accounts come with OpenAI-compatible groups that list models.
configFlows["a compatible group's model is found by search, under the group's name"].mock = [
  "--scenario",
  "cases",
];
