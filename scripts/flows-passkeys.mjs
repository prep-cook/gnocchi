// The flow of flows-check.mjs for passkeys, with Chrome's virtual authenticator in the place of a
// finger. A passkey belongs to a host name, so the page is opened at localhost, not at 127.0.0.1.
import assert from "node:assert/strict";
import { dialog, KEY, shows, until, writes } from "./flows-kit.mjs";
import { signIn } from "./sign-in.mjs";

/** Gives the page's browser a device that holds passkeys and says yes at once. */
export async function addAuthenticator(page) {
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("WebAuthn.enable");
  await devtools.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
}

const ACCESS = "#overview?open=settings&section=access";
const typeKey = (page, key) =>
  dialog(page)
    .getByRole("textbox", { name: /Management key/ })
    .fill(key);

/**
 * What a password manager looks for: the saved key's field in a form of its own, whose user name is
 * a hidden one and not the passkey's name.
 */
async function takesSavedKey(page) {
  const form = dialog(page).locator("form");
  assert.equal(await form.locator('input[autocomplete="current-password"]').count(), 1);
  const username = form.locator('input[name="username"][autocomplete="username"]');
  assert.equal(await username.count(), 1);
  assert.equal(await username.isHidden(), true);
  assert.equal(await username.inputValue(), new URL(page.url()).host);
  assert.equal(await form.getByRole("textbox", { name: "Name", exact: true }).count(), 0);
}

export const passkeyFlows = {
  async "a passkey is deleted at an address where passkeys do not work"({ base, visit }) {
    const page = await visit();
    await addAuthenticator(page);
    await page.goto(`${base.replace("127.0.0.1", "localhost")}/${ACCESS}`);
    await signIn(page, KEY);
    await dialog(page).getByRole("button", { name: "Add a passkey", exact: true }).click();
    await dialog(page).getByRole("textbox", { name: "Name", exact: true }).fill("Lost phone");
    await typeKey(page, KEY);
    await dialog(page).getByRole("button", { name: "Add", exact: true }).click();
    await shows(page, "Passkey Lost phone added.");

    // The same server under its IP address, at which no passkey works.
    await page.goto(`${base}/${ACCESS}`);
    await signIn(page, KEY);
    // Once the row says why, it has settled on what it offers.
    await shows(page, /Passkeys work only when/);
    const remove = dialog(page).getByRole("button", { name: "Delete Lost phone" });
    await remove.waitFor();
    assert.equal(await page.getByRole("button", { name: "Add a passkey" }).count(), 0);
    await remove.click();
    await typeKey(page, KEY);
    await dialog(page).getByRole("button", { name: "Delete", exact: true }).click();
    await shows(page, /Passkey deleted, so every browser was signed out/);
  },

  async "a passkey is added, signs in, and signs every browser out when it is deleted"({
    base,
    visit,
  }) {
    const page = await visit();
    await addAuthenticator(page);
    await page.goto(`${base.replace("127.0.0.1", "localhost")}/${ACCESS}`);
    const sent = writes(page);
    await signIn(page, KEY);

    const add = dialog(page).getByRole("button", { name: "Add a passkey", exact: true });
    await add.click();
    const name = dialog(page).getByRole("textbox", { name: "Name", exact: true });
    assert.match(await name.inputValue(), /^Chrome on /);
    await takesSavedKey(page);
    await name.fill("Test laptop");
    await typeKey(page, "wrong");
    await page.keyboard.press("Enter");
    await shows(page, "Wrong key.");
    await typeKey(page, KEY);
    await dialog(page).getByRole("button", { name: "Add", exact: true }).click();
    await shows(page, "Passkey Test laptop added.");
    const remove = dialog(page).getByRole("button", { name: "Delete Test laptop" });
    await remove.waitFor();
    const hasFocus = () => add.evaluate((button) => button === document.activeElement);
    await until(hasFocus, "the focus to return to the button");

    await dialog(page).getByRole("button", { name: "Close", exact: true }).click();
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    const withPasskey = page.getByRole("button", { name: "Sign in with a passkey" });
    await withPasskey.waitFor();
    sent.length = 0;
    await withPasskey.click();
    await page.getByRole("button", { name: "Settings" }).waitFor();
    assert.deepEqual(
      sent.map((s) => s.line),
      ["POST /admin/v0/session/passkey/options", "POST /admin/v0/session/passkey/finish"],
    );

    await page.evaluate((hash) => (location.hash = hash), ACCESS);
    await remove.click();
    await shows(page, /every browser is signed out, including this one/);
    await takesSavedKey(page);
    await typeKey(page, KEY);
    await page.keyboard.press("Enter");
    await shows(page, /Passkey deleted, so every browser was signed out/);
    await withPasskey.waitFor();
  },
};
