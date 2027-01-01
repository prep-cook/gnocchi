// The first journey: an empty server, its first client key, and a tool set up with that key.
import assert from "node:assert/strict";
import { dialog, rows, shows } from "../flows-kit.mjs";
import { pageTitle } from "../page-title.mjs";
import { signIn } from "../sign-in.mjs";
import { gone, HELLO, press, relay } from "./kit.mjs";
import { ask, KEY } from "./server.mjs";

/**
 * Each tool's settings name this dashboard's address and the key shortened. Cursor asks from its own
 * servers, so at a local address it gets a place to fill in.
 */
async function toolsShown(page, base, key) {
  const shortened = `${key.slice(0, 3)}…${key.slice(-4)}`;
  for (const tool of ["Codex CLI", "Cursor", "OpenAI SDK", "Anthropic SDK", "curl", "Claude Code"]) {
    await dialog(page).getByText(tool, { exact: true }).click();
    await press(dialog(page), "Continue");
    const text = await dialog(page).locator("pre").textContent();
    assert.ok(text.includes(tool === "Cursor" ? "https://your-public-address/v1" : base), text);
    assert.ok(text.includes(shortened) && !text.includes(key), `${tool}: the key is not shortened`);
    if (tool !== "Claude Code") await press(dialog(page), "Back");
  }
}

export const startJourneys = {
  async "first start: an empty server is signed in to, and its first key works in a tool"(env) {
    const { base, configure, expects, listed, provider, visit } = env;
    const page = await visit("");
    const secretsRead = [];
    page.on("request", (request) => {
      const { pathname, searchParams } = new URL(request.url());
      if (searchParams.get("include_secrets") === "true") secretsRead.push(pathname);
    });
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
    expects(/^401 POST \/admin\/v0\/session$/);
    await signIn(page, "wrong-key");
    await shows(page, "Wrong key.");
    assert.equal(await page.getByRole("navigation").count(), 0);
    await signIn(page, KEY);
    await pageTitle(page, "Overview").waitFor();
    const kept = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
    assert.ok(!kept.includes(KEY), "the management key is in the browser's storage");
    const steps = page.getByRole("main").getByRole("list", { name: "Get started" });
    await steps.waitFor();
    assert.equal(await steps.getByText("completed").count(), 0);

    await steps.getByRole("link", { name: "Create key" }).click();
    await pageTitle(page, "Client keys").waitFor();
    await page.getByRole("button", { name: "Add key", exact: true }).first().click();
    await dialog(page).getByRole("textbox", { name: /^Name/ }).fill("first tool");
    await press(dialog(page), "Add and copy");
    await gone(page);
    // The key that was copied is the one the server takes, and it takes no other.
    const key = await clipboard();
    assert.equal((await listed(key)).status, 200);
    assert.equal((await listed("sk-another")).status, 401);

    // A provider behind the server, so that the tool's request has an answer.
    await configure([relay(provider)]);
    await page.reload();
    const row = rows(page).filter({ hasText: "first tool" });
    await row.waitFor();
    assert.deepEqual(secretsRead, []);
    await row.getByRole("button", { name: /^Set up a tool: / }).click();
    await toolsShown(page, base, key);
    await dialog(page).getByRole("combobox", { name: "Model" }).waitFor();
    await press(dialog(page), "Copy settings");
    await shows(page, "Copied.");
    const settings = await clipboard();
    const of = (name) => new RegExp(`export ${name}='?([^'\\n]+)`).exec(settings)?.[1];
    const model = of("ANTHROPIC_MODEL");
    const asTool = { format: "claude" };
    const answer = await ask(of("ANTHROPIC_BASE_URL"), of("ANTHROPIC_AUTH_TOKEN"), model, asTool);
    assert.equal(answer.status, 200, answer.text);
    assert.ok(answer.text.includes(HELLO), answer.text);
    assert.equal(provider.received.at(-1).model, model);
    await press(dialog(page), "Continue");
    await shows(page, "Connection works");
    await shows(page, "This key can use 1 model.");
    assert.equal(secretsRead.length, 1);
    assert.match(secretsRead[0], /\/config\/resources\/client-key\/[^/]+$/);
  },

  async "first start: Get started leaves by itself once an account is there"({ open, addAccount }) {
    const page = await open("overview");
    const main = page.getByRole("main");
    const steps = main.getByRole("list", { name: "Get started" });
    await steps.waitFor();
    await addAccount("first");
    // The page reads the accounts every ten seconds.
    await steps.waitFor({ state: "detached", timeout: 15_000 });
    await main.getByRole("link", { name: /^Kimi, / }).waitFor();
  },
};
