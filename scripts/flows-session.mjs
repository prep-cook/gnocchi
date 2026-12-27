// The flows of flows-check.mjs on the session: the cookie is no session without the dashboard's
// token, and the tabs of one browser share both.
import assert from "node:assert/strict";
import { dashboard, KEY, TOKEN } from "./flows-kit.mjs";
import { pageTitle } from "./page-title.mjs";
import { signIn } from "./sign-in.mjs";

const keyField = (page) => page.getByRole("textbox", { name: /Management key/ });
const read = (page, headers) =>
  page.evaluate(async (headers) => (await fetch("/admin/v0/session", { headers })).status, headers);

export const sessionFlows = {
  async "the session cookie alone is refused, and the sign-in page appears"({ open }) {
    const page = await open("overview");
    assert.equal(await read(page, await dashboard(page)), 204);
    // What another service on this host could send: the browser gives it the cookie, not the token.
    assert.equal(await read(page, { "X-Ck-Dashboard": "1" }), 401);
    await page.evaluate((name) => localStorage.removeItem(name), TOKEN);
    await page.evaluate(() => (location.hash = "#clients"));
    // A read of the new page, or the next poll, is refused.
    await keyField(page).waitFor({ timeout: 15_000 });

    const asked = [];
    page.on("request", (request) => asked.push(new URL(request.url()).pathname));
    await page.reload();
    await keyField(page).waitFor();
    assert.ok(!asked.includes("/admin/v0/session"), "no token, so no session to ask about");
  },

  async "a tab takes up another tab's new token, and signs out with it"({ base, visit }) {
    // This one stays at the sign-in form while the next one signs in.
    const second = await visit("overview");
    await keyField(second).waitFor();
    const first = await second.context().newPage();
    await first.goto(`${base}/#overview`);
    await signIn(first, KEY);
    await pageTitle(first, "Overview").waitFor();
    const before = await dashboard(first);

    // Its session takes the place of the first one, whose token no longer counts.
    await signIn(second, KEY);
    await pageTitle(second, "Overview").waitFor();
    const now = await dashboard(first);
    assert.notDeepEqual(now, before);
    const sent = first.waitForRequest("**/admin/v0/**", { timeout: 15_000 });
    await first.evaluate(() => (location.hash = "#clients"));
    const request = await sent;
    assert.equal(request.headers()["x-ck-dashboard"], now["X-Ck-Dashboard"]);
    assert.notEqual((await request.response()).status(), 401);
    await pageTitle(first, "Client keys").waitFor();

    // A tab opened later is signed in without the key.
    const later = await second.context().newPage();
    await later.goto(`${base}/#overview`);
    await pageTitle(later, "Overview").waitFor();

    await second.getByRole("button", { name: "Sign out", exact: true }).click();
    for (const page of [second, first, later]) await keyField(page).waitFor();
    assert.deepEqual(await dashboard(first), { "X-Ck-Dashboard": null });
  },
};
