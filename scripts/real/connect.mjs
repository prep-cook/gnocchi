// The sign-ins that the wizard offers. Only the one from a file can be completed here, and none may
// reach its provider: the server's outbound proxy is the journey's own provider, which passes
// nothing on.
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { dialog, shows } from "../flows-kit.mjs";
import { gone, press } from "./kit.mjs";

/** Where the link of each leads that the server starts by itself. */
const BY_BROWSER = {
  Claude: "https://claude.ai/",
  Codex: "https://auth.openai.com/",
  Antigravity: "https://accounts.google.com/",
  Devin: "https://app.devin.ai/",
};
/** Those whose link and code come from the provider, which is not asked here. */
const BY_DEVICE = ["xAI", "Meta", "Kimi", "Kimi (kimi.ai)", "Copilot"];

/** Chooses a sign-in in the wizard and resolves with the server's answer to its start. */
async function start(page, kind) {
  await press(page, "Add account");
  await dialog(page).getByText(kind, { exact: true }).click();
  const made = page.waitForResponse(
    (r) => r.url().endsWith("/admin/v0/sign-ins") && r.request().method() === "POST",
  );
  await press(dialog(page), "Continue");
  return made;
}

/** Uploads `account` as the wizard's Vertex file and resolves with the server's answer. */
async function uploadVertex(page, account) {
  await press(page, "Add account");
  await dialog(page).getByText("Vertex AI", { exact: true }).click();
  await press(dialog(page), "Continue");
  const buffer = Buffer.from(JSON.stringify(account));
  const file = { name: "account.json", mimeType: "application/json", buffer };
  await dialog(page).locator('input[type="file"]').setInputFiles(file);
  const answered = page.waitForResponse((r) => r.url().includes("/credentials/imports"));
  await press(dialog(page), "Upload");
  return answered;
}

/**
 * An approval that the provider does not confirm adds no account, and can be tried again. Part of
 * the journey below, as every server takes the browser back at the same port of this computer.
 */
async function unconfirmed({ manage }, page) {
  const { url } = await (await start(page, "Codex")).json();
  const { redirect_uri: back, state } = Object.fromEntries(new URL(url).searchParams);
  await dialog(page).getByText("Page won’t open after signing in?").click();
  const field = dialog(page).getByLabel("Paste that page’s full address");
  await field.fill(`${back}?code=made-up&state=${state}`);
  await press(dialog(page), "Send");
  await shows(dialog(page), "Codex sign-in failed");
  await shows(dialog(page), /could not get tokens from the provider/);
  assert.deepEqual((await manage("GET", "/admin/v0/credentials")).body.credentials, []);
  await press(dialog(page), "Retry");
  await dialog(page).getByRole("link", { name: "Open sign-in page" }).waitFor();
}

export const connectJourneys = {
  async "sign-ins: one by browser shows its link, and is cancelled on the server"(env) {
    const { open, configure, provider, manage } = env;
    await configure([{ op: "set", path: "requests/proxy-url", value: provider.url }]);
    const page = await open("accounts");
    // Beside the sign-ins of these two journeys: a Vertex file and an API key.
    const count = Object.keys(BY_BROWSER).length + BY_DEVICE.length + 2;
    assert.equal((await offered(page)).length, count, "a sign-in that no journey starts");
    for (const [kind, site] of Object.entries(BY_BROWSER)) {
      const { id, url } = await (await start(page, kind)).json();
      const link = dialog(page).getByRole("link", { name: "Open sign-in page" });
      assert.equal(await link.getAttribute("href"), url);
      assert.ok(url.startsWith(site), url);
      const path = `/admin/v0/sign-ins/${id}`;
      assert.equal((await manage("GET", path)).body.status, "pending");
      const cancelled = page.waitForResponse((r) => r.request().method() === "DELETE");
      await press(dialog(page), "Close");
      assert.equal((await cancelled).status(), 200);
      await gone(page);
      assert.equal((await manage("GET", path)).status, 404);
    }
    await unconfirmed(env, page);
  },

  async "sign-ins: a Vertex service account is added from its file"(env) {
    const { open, configure, provider, manage } = env;
    await configure([{ op: "set", path: "requests/proxy-url", value: provider.url }]);
    const page = await open("accounts");
    const { privateKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
      publicKeyEncoding: { type: "spki", format: "pem" },
    });
    const answered = await uploadVertex(page, {
      type: "service_account",
      project_id: "journey-project",
      client_email: "journey@journey-project.iam.gserviceaccount.com",
      private_key: privateKey,
    });
    assert.equal(answered.status(), 200);
    await shows(dialog(page), "Vertex AI account added");
    const { credentials } = (await manage("GET", "/admin/v0/credentials")).body;
    assert.deepEqual(
      credentials.map((a) => a.provider),
      ["vertex"],
    );
  },

  async "sign-ins: a file that is no Vertex service account is refused"({ open, manage, expects }) {
    const page = await open("accounts");
    expects(/^400 POST \/admin\/v0\/credentials\/imports$/);
    assert.equal((await uploadVertex(page, {})).status(), 400);
    await dialog(page).getByRole("button", { name: "Upload", exact: true }).waitFor();
    assert.equal(await dialog(page).getByText("Vertex AI account added").count(), 0);
    assert.deepEqual((await manage("GET", "/admin/v0/credentials")).body.credentials, []);
  },

  async "sign-ins: one by device code says that it could not start"(env) {
    const { open, configure, provider, expects } = env;
    await configure([{ op: "set", path: "requests/proxy-url", value: provider.url }]);
    const page = await open("accounts");
    expects(/^500 POST \/admin\/v0\/sign-ins$/);
    for (const kind of BY_DEVICE) {
      assert.equal((await start(page, kind)).status(), 500);
      await shows(dialog(page), `${kind} sign-in failed`);
      await shows(dialog(page), "The server could not start the sign-in.");
      await press(dialog(page), "Close");
      await gone(page);
    }
  },
};

/** What the wizard lets a person choose. */
async function offered(page) {
  await press(page, "Add account");
  const choices = dialog(page).getByRole("radio");
  await choices.first().waitFor();
  const kinds = await choices.evaluateAll((all) => all.map((choice) => choice.value));
  await press(dialog(page), "Close");
  await gone(page);
  return kinds;
}
