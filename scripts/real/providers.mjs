// The journeys through the providers' API keys: each kind is added by the wizard and serves, and one
// group is changed in every way the page offers.
import assert from "node:assert/strict";
import { dialog, rows, shows } from "../flows-kit.mjs";
import {
  CLIENT,
  clientKey,
  gone,
  go,
  HELLO,
  keyOf,
  listedUnder,
  MODEL,
  press,
  relay,
  textbox,
} from "./kit.mjs";

const KEYS = "accounts?type=key";

/** Adds a key through the wizard; `fields` holds the texts it asks for. */
async function addKey(page, kind, fields, models = []) {
  await page.getByRole("button", { name: "Add account" }).click();
  await dialog(page).getByText("API key", { exact: true }).click();
  await press(dialog(page), "Continue");
  const provider = dialog(page).getByRole("combobox", { name: "Provider" });
  await provider.click();
  await page.getByRole("option", { name: kind, exact: true }).click();
  for (const [name, text] of Object.entries(fields)) await textbox(dialog(page), name).fill(text);
  for (const model of models) {
    await dialog(page).getByRole("combobox", { name: "Models" }).fill(model);
    await page.keyboard.press("Tab");
  }
  await press(dialog(page), "Add");
  await dialog(page).getByText("API key added").waitFor();
  await press(dialog(page), "Done");
  await gone(page);
}

/** The one key group of the page. */
const group = (page) => rows(page).first();

async function edit(page, change) {
  await group(page).getByRole("button", { name: /^Edit: / }).click();
  await change(dialog(page));
  await press(dialog(page), "Save");
  await gone(page);
}

/** Gives the group another address, which asks for its key again. */
const move = (url, secret) => async (form) => {
  await form.getByRole("textbox", { name: /^Base URL/ }).fill(url);
  await form.getByRole("textbox", { name: /^Key 1 / }).fill(secret);
};

/** A key of `kind` is added, and a request for `model` in the kind's own format comes back. */
const serves = (kind, { model, format, path, url }) =>
  async function ({ open, ask, configure, provider, listed }) {
    await configure([clientKey]);
    const page = await open(KEYS);
    const secret = `provider-key-${format}`;
    await addKey(page, kind, { ...(url && { URL: `${provider.url}${url}` }), "API key": secret });
    // The wizard asks for no address where the provider has one of its own.
    if (!url) await edit(page, move(provider.url, secret));
    assert.ok((await listed(CLIENT)).ids.includes(model), `${model} is not served`);
    for (const stream of [false, true]) {
      const answer = await ask(CLIENT, model, { format, stream });
      assert.equal(answer.status, 200, answer.text);
      assert.ok(answer.text.includes(HELLO), answer.text);
      const request = provider.received.at(-1);
      assert.equal(keyOf(request), secret);
      assert.match(request.path, path);
      assert.equal(request.model, model);
    }
    await go(page, `models?q=${model}`);
    await listedUnder(page, "Available", model);
  };

export const providerJourneys = {
  "providers: a Claude key added by the wizard serves": serves("Claude", {
    model: "claude-sonnet-4-5-20250929",
    format: "claude",
    path: /^\/v1\/messages$/,
  }),
  "providers: a Codex key added by the wizard serves": serves("Codex", {
    model: "gpt-5.5",
    format: "responses",
    path: /^\/v1\/responses$/,
    url: "/v1",
  }),
  "providers: a Gemini key added by the wizard serves": serves("Gemini", {
    model: "gemini-2.5-pro",
    format: "gemini",
    path: /^\/v1beta\/models\/gemini-2\.5-pro:/,
  }),
  "providers: a Vertex key added by the wizard serves": serves("Vertex", {
    model: "gemini-2.5-pro",
    format: "gemini",
    path: /\/publishers\/google\/models\/gemini-2\.5-pro:/,
  }),
  "providers: an Interactions key added by the wizard serves": serves("Interactions", {
    model: "gemini-2.5-pro",
    format: "gemini",
    path: /^\/v1beta\/interactions$/,
  }),
  "providers: an xAI key added by the wizard serves": serves("xAI", {
    model: "grok-4.5",
    format: "chat",
    path: /^\/v1\/(responses|chat\/completions)$/,
    url: "/v1",
  }),
  "providers: a Meta key added by the wizard serves": serves("Meta", {
    model: "muse-spark-1.3",
    format: "chat",
    path: /\/(responses|chat\/completions)$/,
  }),

  async "providers: a compatible group is added, edited,switched off and on, and deleted"(env) {
    const { open, ask, configure, provider, listed } = env;
    await configure([clientKey]);
    const page = await open(KEYS);
    const fields = { Name: "relay", URL: `${provider.url}/v1`, "API key": "provider-key-first" };
    await addKey(page, "OpenAI-compatible", fields, [MODEL, "real-model-2 = second"]);
    assert.deepEqual((await listed(CLIENT)).ids.toSorted(), [MODEL, "second"]);
    assert.equal((await ask(CLIENT, "second")).status, 200);
    assert.equal(provider.received.at(-1).model, "real-model-2");
    await go(page, "models");
    await listedUnder(page, "Available", "second");

    await go(page, KEYS);
    await edit(page, async (form) => {
      // The form holds no key, so the server puts the stored one into the request.
      await press(form, "Test");
      await shows(page, "The key works: 3 models listed.");
      const test = provider.received.at(-1);
      assert.deepEqual([test.path, keyOf(test)], ["/v1/models", "provider-key-first"]);
      await move(`${provider.url}/other/v1`, "provider-key-next")(form);
      await form.getByRole("button", { name: /^Remove real-model-2/ }).click();
    });
    assert.deepEqual((await listed(CLIENT)).ids, [MODEL]);
    assert.equal((await ask(CLIENT, MODEL)).status, 200);
    assert.equal(keyOf(provider.received.at(-1)), "provider-key-next");
    assert.equal(provider.received.at(-1).path, "/other/v1/chat/completions");

    const toggle = group(page).getByRole("switch");
    await toggle.click();
    await shows(page, "Group disabled.");
    const off = await ask(CLIENT, MODEL);
    assert.equal(off.status, 404);
    assert.equal(JSON.parse(off.text).error.code, "model_not_found");
    await toggle.click();
    await shows(page, "Group enabled.");
    assert.equal((await ask(CLIENT, MODEL)).status, 200);

    await group(page).getByRole("button", { name: /^Delete: / }).click();
    await press(dialog(page), "Delete");
    await shows(page, "Group deleted.");
    assert.deepEqual((await listed(CLIENT)).ids, []);
  },

  async "providers: a key's weight decides how many requests it gets"(env) {
    const { open, ask, configure, provider } = env;
    const keys = [{ "api-key": "provider-key-1" }, { "api-key": "provider-key-2" }];
    await configure([
      clientKey,
      relay(provider, { keys }),
      { op: "set", path: "routing/session-affinity", value: false },
      { op: "set", path: "routing/strategy", value: "weighted-round-robin" },
    ]);
    const page = await open(KEYS);
    await edit(page, (form) => form.getByLabel("Weight of key 1", { exact: true }).fill("3"));
    for (let i = 0; i < 8; i++) await ask(CLIENT, MODEL);
    const first = provider.received.filter((request) => keyOf(request) === "provider-key-1");
    assert.deepEqual([first.length, provider.received.length], [6, 8]);
  },
};
