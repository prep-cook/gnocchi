// What needs a person: the accounts and the provider key groups that lib/triage.ts puts in "act",
// and what brings each one back.
import type { Credential } from "./api/credentials.ts";
import { accountRow, provider, upstreamMessage, type AccountRow } from "./credentials.ts";
import { entryId, showOf, type Entry, type Show } from "./providerGroups.ts";
import { canConnect } from "./signInProviders.ts";
import { keyStepOf, stepOf } from "./triage.ts";

export type AccountItem = { kind: "account"; id: string; account: Credential; view: AccountRow };
export type KeyItem = { kind: "key"; id: string; entry: Entry; show: Show };
export type Item = AccountItem | KeyItem;

/** The accounts in the order the server lists them. Quota is left out: it asks nobody to act. */
export function accountItems(list: Credential[], now: number): AccountItem[] {
  return list.flatMap((account): AccountItem[] => {
    const view = accountRow(account, null, false, now);
    if (stepOf(view) !== "act") return [];
    // One file can hold several accounts, so its name alone does not tell them apart.
    return [{ kind: "account", id: `${account.name}:${account.auth_index}`, account, view }];
  });
}

export const keyItems = (entries: Entry[]): KeyItem[] =>
  entries.flatMap((entry): KeyItem[] => {
    const show = showOf(entry);
    return keyStepOf(show) === "act" ? [{ kind: "key", id: entryId(entry), entry, show }] : [];
  });

/** What the server says of a file whose `type` it does not know. */
const UNSUPPORTED = "unsupported credential type";

/**
 * What brings an account back: signing in again where the wizard can, verifying it on the provider's
 * page, switching it on once the provider has restored it, trying it again once what the provider
 * said is dealt with, or another file in place of one the server cannot use.
 */
export function fixOf({
  account,
  view,
}: AccountItem): "signIn" | "verify" | "enable" | "retry" | "replace" {
  if (view.state.state === "suspended") return "enable";
  if (view.state.state === "verify") return "verify";
  if (account.status_message === UNSUPPORTED) return "replace";
  return view.state.state === "signIn" && canConnect(provider(account)) ? "signIn" : "retry";
}

/** The provider let the account sign in and then refused it. */
export const isDenied = ({ account, view }: AccountItem) =>
  (view.state.state === "error" || view.state.state === "unavailable") &&
  /\b403\b|permission.?denied|forbidden/i.test(upstreamMessage(account));

/** The other accounts of the same file, which are switched on and off with it. */
export function sameFile(account: Credential, list: Credential[]): Credential[] {
  if (account.runtime_only) return [];
  const fileOf = (a: Credential) => a.path || a.name;
  return list.filter(
    (a) =>
      !a.runtime_only &&
      fileOf(a) === fileOf(account) &&
      (a.id !== account.id || a.auth_index !== account.auth_index),
  );
}
