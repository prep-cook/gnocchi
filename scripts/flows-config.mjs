// The flows of flows-check.mjs that write the configuration from its pages: model rules, payload
// rules and client keys, and the wizard that hands a client key to a tool.
import assert from "node:assert/strict";
import { dialog, rows, shows, until, writes } from "./flows-kit.mjs";

const gone = (page) => page.locator("dialog[open]").waitFor({ state: "detached" });
const rulesTab = async (page) => {
  await page.getByRole("button", { name: "Aliases and exclusions" }).click();
  await rows(page).first().waitFor();
};

export const configFlows = {
  async "an alias is added, and removed after a question"({ open }) {
    const page = await open("models");
    await page.getByRole("button", { name: "Add alias" }).click();
    await dialog(page).getByRole("textbox", { name: "Model" }).fill("claude-opus-4-1");
    await dialog(page).getByRole("textbox", { name: "Alias" }).fill("flow-opus");
    await dialog(page).getByRole("button", { name: "Add", exact: true }).click();
    await gone(page);
    await rulesTab(page);
    const row = rows(page).filter({ hasText: "flow-opus" });
    await row.filter({ hasText: "claude-opus-4-1" }).waitFor();
    const sent = writes(page);
    await row.getByRole("button", { name: "Remove flow-opus" }).click();
    await page.getByRole("alertdialog", { name: /flow-opus/ }).waitFor();
    assert.deepEqual(sent, []);
    await dialog(page).getByRole("button", { name: "Remove alias" }).click();
    await row.waitFor({ state: "detached" });
  },

  async "a model is excluded"({ open }) {
    const page = await open("models");
    await page.getByRole("button", { name: "Exclude model" }).click();
    await dialog(page).getByRole("textbox", { name: "Model" }).fill("claude-haiku-4-5");
    await dialog(page).getByRole("button", { name: "Exclude", exact: true }).click();
    await gone(page);
    await rulesTab(page);
    await rows(page)
      .filter({ hasText: "claude-haiku-4-5" })
      .filter({ hasText: "Hidden and refused" })
      .waitFor();
  },

  async "a payload rule is added and removed"({ open }) {
    const page = await open("models?view=payload");
    await rows(page).first().waitFor();
    const before = await rows(page).count();
    await page.getByRole("button", { name: "Add rule" }).click();
    await dialog(page).getByRole("textbox", { name: "Models" }).fill("flow-*");
    await dialog(page).getByRole("textbox", { name: "Field" }).fill("temperature");
    await dialog(page).getByRole("textbox", { name: "Value" }).fill("0.5");
    await dialog(page).getByRole("button", { name: "Add", exact: true }).click();
    await gone(page);
    const row = rows(page).filter({ hasText: "flow-*" });
    await row.filter({ hasText: "temperature" }).waitFor();
    const sent = writes(page);
    await row.getByRole("button", { name: "Remove the rule for flow-*" }).click();
    await dialog(page).getByRole("heading", { name: "Remove this rule?" }).waitFor();
    assert.deepEqual(sent, []);
    await dialog(page).getByRole("button", { name: "Remove" }).click();
    await row.waitFor({ state: "detached" });
    assert.equal(await rows(page).count(), before);
  },

  async "a client key is added and revoked"({ open }) {
    const page = await open("clients");
    await rows(page).first().waitFor();
    const before = await rows(page).count();
    await page.getByRole("button", { name: "Add key" }).click();
    const field = dialog(page).getByRole("textbox", { name: "Key" });
    assert.match(await field.inputValue(), /^sk-/);
    await dialog(page).getByRole("button", { name: "Add and copy" }).click();
    await gone(page);
    await until(async () => (await rows(page).count()) === before + 1, "the new key's row");
    const added = rows(page).last();
    await added.getByRole("button", { name: /^Actions for / }).click();
    await page.getByRole("menuitem", { name: "Revoke" }).click();
    const sent = writes(page);
    await dialog(page)
      .getByRole("heading", { name: /^Revoke Key / })
      .waitFor();
    await dialog(page).getByRole("button", { name: "Revoke" }).click();
    await until(async () => (await rows(page).count()) === before, "the key to leave");
    assert.equal(sent.length, 1, sent.map((w) => w.line).join(", "));
  },

  async "the tool wizard goes from a tool to a working connection"({ open }) {
    const page = await open("clients");
    await page.getByRole("button", { name: "Set up a tool" }).first().click();
    await dialog(page).getByText("Codex CLI", { exact: true }).click();
    await dialog(page).getByRole("button", { name: "Continue" }).click();
    await dialog(page).getByRole("button", { name: "Copy settings" }).waitFor();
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
