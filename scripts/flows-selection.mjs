// The flows of flows-check.mjs on the key groups of the accounts page: selected with accounts,
// switched and deleted in bulk, and a cooling key's reset.
import assert from "node:assert/strict";
import { accountRows, bar, card, firstOf, keyRow } from "./flows-accounts.mjs";
import {
  accounts,
  answer,
  dialog,
  hold,
  many,
  refusal,
  shows,
  until,
  writes,
} from "./flows-kit.mjs";

const configWrites = (sent) => sent.filter((w) => w.line.endsWith("/config/apply"));

async function mixedOff({ open }) {
  const page = await open("accounts");
  const claude = card(page, "Claude");
  await accountRows(claude).first().waitFor();
  const { row } = await firstOf(claude, "Ready");
  const team = keyRow(claude, "team");
  await row.getByRole("checkbox").check();
  await team.getByRole("checkbox").check();
  await shows(page, "1 account and 1 key group selected");
  const refresh = bar(page).getByRole("button", { name: "Renew token" });
  assert.ok(await refresh.isEnabled(), "refresh acts on the account");
  const sent = writes(page);
  await bar(page).getByRole("button", { name: "Disable" }).click();
  await shows(page, "1 account disabled, 1 key group disabled");
  await row.filter({ hasText: "Disabled" }).waitFor();
  await team.filter({ hasText: "Disabled" }).waitFor();
  assert.equal(configWrites(sent).length, 1, sent.map((w) => w.line).join(", "));
  await page.getByRole("button", { name: "Undo for key groups", exact: true }).click();
  await shows(page, "Change undone.");
  await team.filter({ hasText: "Disabled" }).waitFor({ state: "detached" });
  await row.filter({ hasText: "Disabled" }).waitFor();
}

async function keysDeleted({ open }) {
  const page = await open("accounts");
  const team = keyRow(card(page, "Claude"), "team");
  const relay = keyRow(card(page, "Codex"), "relay");
  await team.getByRole("checkbox").check();
  await relay.getByRole("checkbox").check();
  await shows(page, "2 key groups selected");
  assert.ok(
    await bar(page).getByRole("button", { name: "Renew token" }).isDisabled(),
    "refresh without an account",
  );
  await bar(page).getByRole("button", { name: "Delete" }).click();
  const question = dialog(page);
  await question.getByRole("heading", { name: "Delete 2 key groups?" }).waitFor();
  const text = await question.innerText();
  for (const name of ["team", "relay"]) assert.ok(text.includes(name), `${name} not in "${text}"`);
  const sent = writes(page);
  await question.getByRole("button", { name: "Delete" }).click();
  await team.waitFor({ state: "detached" });
  await relay.waitFor({ state: "detached" });
  assert.equal(configWrites(sent).length, 1, sent.map((w) => w.line).join(", "));
}

async function keyReset({ open }) {
  const page = await open("accounts");
  const backup = keyRow(card(page, "Codex"), "relay-backup");
  await backup.filter({ hasText: "Back in" }).waitFor();
  // Every key of the group waits, so the row has the button an account's has.
  await backup.getByRole("button", { name: "Reset cooldown" }).waitFor();
  await backup.getByRole("link", { name: "relay-backup", exact: true }).click();
  await page.getByRole("heading", { level: 3, name: "relay-backup" }).waitFor();
  const sent = writes(page);
  await page.getByRole("button", { name: /^Reset cooldown: …/ }).click();
  await dialog(page).getByRole("button", { name: "Reset cooldown" }).click();
  await shows(page, "Cooldown cleared");
  await backup.filter({ hasText: "Back in" }).waitFor({ state: "detached" });
  assert.equal(sent.length, 1, sent.map((w) => w.line).join(", "));
  assert.match(sent[0].line, /\/upstream-keys\/codex\/[^/]+\/cooldown\/reset$/);
}

/** Another tab writes the selected group; this one rereads it and may not delete what it now is. */
async function replacedKey({ open }) {
  const page = await open("accounts");
  const team = keyRow(card(page, "Claude"), "team");
  await team.getByRole("checkbox").check();
  const other = await open("accounts");
  await keyRow(card(other, "Claude"), "team").getByRole("switch").click();
  await shows(other, "Group disabled.");
  // A write of another group, which is not selected, rereads the configuration here.
  await keyRow(card(page, "Codex"), "relay").getByRole("switch").click();
  await team.filter({ hasText: "Disabled" }).waitFor();
  const remove = async () => {
    await bar(page).getByRole("button", { name: "Delete" }).click();
    await dialog(page).getByRole("button", { name: "Delete" }).click();
  };
  const sent = writes(page);
  await remove();
  await shows(page, "Changed on the server; nothing was written");
  assert.equal(configWrites(sent).length, 0, "the changed group was written");
  assert.equal(await team.count(), 1);
  // The refusal showed the group as it is, so the next press means that one.
  await remove();
  await team.waitFor({ state: "detached" });
}

async function switchedHere({ open }) {
  const page = await open("accounts");
  const team = keyRow(card(page, "Claude"), "team");
  await team.getByRole("checkbox").check();
  await team.getByRole("switch").click();
  await team.filter({ hasText: "Disabled" }).waitFor();
  await bar(page).getByRole("button", { name: "Delete" }).click();
  await dialog(page).getByRole("button", { name: "Delete" }).click();
  await team.waitFor({ state: "detached" });
}

/** Another tab writes the group between this page's own switch and the reread of it. */
async function writtenBetween({ open }) {
  const page = await open("accounts");
  const team = keyRow(card(page, "Claude"), "team");
  await team.getByRole("checkbox").check();
  let release;
  const released = new Promise((resolve) => (release = resolve));
  await page.route("**/admin/v0/config/effective", async (route) => {
    await released;
    await route.fallback();
  });
  const stored = page.waitForResponse((r) => r.url().endsWith("/config/apply"));
  await team.getByRole("switch").click();
  await stored;
  const other = await open("accounts");
  await keyRow(card(other, "Claude"), "team").getByRole("switch").click();
  await shows(other, "Group enabled.");
  release();
  await shows(page, "Group disabled.");
  const sent = writes(page);
  await bar(page).getByRole("button", { name: "Delete" }).click();
  await dialog(page).getByRole("button", { name: "Delete" }).click();
  await shows(page, "Changed on the server; nothing was written");
  assert.equal(configWrites(sent).length, 0, "the other tab's write was deleted");
  assert.equal(await team.count(), 1);
}

async function barWaits({ open }) {
  const page = await open("accounts");
  await keyRow(card(page, "Claude"), "team").getByRole("checkbox").check();
  const release = await hold(page, "/admin/v0/config/apply");
  await keyRow(card(page, "Codex"), "relay").getByRole("switch").click();
  const buttons = ["Disable", "Delete"].map((name) => bar(page).getByRole("button", { name }));
  for (const button of buttons) await until(() => button.isDisabled(), "the bar to wait");
  release();
  for (const button of buttons) await until(() => button.isEnabled(), "the bar to be back");
}

async function oneKeyReset({ open }) {
  let sent = [];
  const cleared = () =>
    sent.flatMap((w) => /\/upstream-keys\/claude\/([^/]+)\/cooldown\/reset$/.exec(w.line)?.[1] ?? []);
  // Both keys of "team" cool, each until its own reset is asked.
  const retry_at = new Date(Date.now() + 3_600_000).toISOString();
  const cools = { scope: "credential", reason: "quota", retry_at, remaining_seconds: 3600 };
  const cooled = (body) => ({
    ...body,
    upstream_keys: body.upstream_keys.map((key) =>
      key.provider === "claude" && !cleared().includes(encodeURIComponent(key.auth_index))
        ? { ...key, cooldowns: [cools] }
        : key,
    ),
  });
  const page = await open("accounts", {
    prepare: (p) => answer(p, "/admin/v0/usage/upstream-keys", cooled),
  });
  sent = writes(page);
  const team = keyRow(card(page, "Claude"), "team");
  await team.getByRole("link", { name: "team", exact: true }).click();
  await page.getByRole("heading", { level: 3, name: "team" }).waitFor();
  // Both keys are too short to be masked in part, so their lines go by place.
  const own = (n) => page.getByRole("button", { name: `Reset cooldown: Key ${n}`, exact: true });
  await own(2).waitFor();
  await own(1).click();
  await dialog(page).getByRole("button", { name: "Reset cooldown" }).click();
  await shows(page, "Cooldown cleared");
  await own(1).waitFor({ state: "detached" });
  assert.equal(await own(2).count(), 1, "the other key still cools");
  assert.equal(cleared().length, 1, sent.map((w) => w.line).join(", "));
}

/** Keeps React's latest tree, through the hook it calls for its devtools. */
const watchReact = (page) =>
  page.addInitScript(() => {
    window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
      supportsFiber: true,
      inject: () => 1,
      checkDCE() {},
      onScheduleFiberRoot() {},
      onCommitFiberRoot: (_, root) => (window.reactRoot = root),
      onCommitFiberUnmount() {},
      onPostCommitFiberRoot() {},
    };
  });

/**
 * How many table rows were drawn since the last call: a row drawn again holds new props, one left
 * alone the same object.
 */
const rowsDrawn = (page) =>
  page.evaluate(() => {
    const seen = (window.seenRows ??= new WeakSet());
    let drawn = 0;
    let total = 0;
    const next = [window.reactRoot.current];
    while (next.length) {
      const fiber = next.pop();
      const props = fiber.memoizedProps;
      // The row itself, not the memo around it, whose props follow every render of the table.
      if (typeof fiber.type === "function" && props?.rowKey !== undefined && props.columns) {
        total += 1;
        if (!seen.has(props)) drawn += 1;
        seen.add(props);
      }
      if (fiber.child) next.push(fiber.child);
      if (fiber.sibling) next.push(fiber.sibling);
    }
    return { drawn, total };
  });

async function phoneTick({ open }) {
  const page = await open("accounts", { phone: true, prepare: watchReact });
  const claude = card(page, "Claude");
  await accountRows(claude).first().waitFor();
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Select several" }).click();
  const boxes = claude.locator("tbody").getByRole("checkbox");
  await boxes.first().check();
  await bar(page).waitFor();
  // Long enough for the first paint's later rows and the quota checks to have been drawn.
  await page.waitForTimeout(1_000);
  const { total } = await rowsDrawn(page);
  assert.ok(total > 3, `${total} rows found`);
  await boxes.nth(1).check();
  assert.ok(await boxes.nth(1).isChecked());
  const { drawn } = await rowsDrawn(page);
  assert.ok(drawn <= 1, `${drawn} of ${total} rows drawn again by one tick`);
}

/** Two accounts in one file, and a third whose tokens the server cannot renew. */
async function sharedFile({ open }) {
  let disabled = false;
  const file = { name: "shared.json", path: "/accounts/shared.json" };
  const inOneFile = (i) => (i < 2 ? { ...file, disabled } : {});
  const page = await open("accounts", {
    prepare: async (p) => {
      await accounts(p, (list) => many([list.find((a) => a.provider === "claude")], 3, inOneFile));
      await p.route("**/admin/v0/credentials/*/refresh", (route) =>
        route.request().url().includes("copy-2")
          ? route.fulfill(refusal(409, "refused", "refresh refused"))
          : route.fulfill({ json: {} }),
      );
      await p.route("**/admin/v0/credentials/batch", (route) => {
        disabled = true;
        return route.fulfill({ json: { deleted: 0, updated: 1 } });
      });
    },
  });
  const box = (i) => page.getByRole("checkbox", { name: `Select copy-${i}@example.invalid` });
  for (const i of [0, 1, 2]) await box(i).check();
  const sent = writes(page);
  await bar(page).getByRole("button", { name: "Renew token" }).click();
  await shows(page, /^Tokens renewed for 1 file\. 1 failed: copy-2@example\.invalid \(.*refresh refused/);
  assert.equal(sent.length, 2, sent.map((w) => w.line).join(", "));

  for (const i of [1, 2]) await box(i).uncheck();
  sent.length = 0;
  await bar(page).getByRole("button", { name: "Disable" }).click();
  await dialog(page).getByText(/^Same files, .*copy-1@example\.invalid/).waitFor();
  await dialog(page).getByRole("button", { name: "Disable" }).click();
  await shows(page, "2 accounts disabled");
  assert.deepEqual(
    sent.map((w) => JSON.parse(w.body).updates.map(({ id }) => id)),
    [["copy-0"]],
  );
}

export const selectionFlows = {
  "accounts of one file are renewed once, and switched together after a question": sharedFile,
  "a key group that another tab wrote is not deleted as selected": replacedKey,
  "a selected key group that this page switched is still deleted": switchedHere,
  "a key group written again before this page reread its own switch is not deleted": writtenBetween,
  "the bar waits for a key group's own switch": barWaits,
  "one of two cooling keys is reset and the other still cools": Object.assign(oneKeyReset, {
    mock: ["--scenario", "cases"],
  }),
  "phone: a tick draws no other row": phoneTick,
  "an account and a key group are switched off together, and the key part is undone": mixedOff,
  "two key groups are deleted together, by one question and one request": keysDeleted,
  "a cooling key is reset from the details": Object.assign(keyReset, {
    mock: ["--scenario", "cases"],
  }),
};
