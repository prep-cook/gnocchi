// Every account as the lists show it.
import type { Credential } from "./api/credentials.ts";
import {
  accountRow,
  buckets,
  credName,
  provider,
  type AccountRow,
  type Buckets,
  type Limits,
} from "./credentials.ts";
import { matchesWords } from "./search.ts";

export interface Row extends Record<string, unknown> {
  /** Id and auth index: two files can share a name. Selection is kept by this key. */
  key: string;
  /** Go's credential id, which every per-credential route accepts; the open row in the hash. */
  id: string;
  account: Credential;
  provider: string;
  name: string;
  view: AccountRow;
  buckets: Buckets | null;
}

export const rowKey = (a: Credential) => `${a.id}\u0000${a.auth_index}`;
export const rowId = (a: Credential) => String(a.id || a.name);

/** What the address of the accounts page keeps. */
export type ListView = {
  q?: string;
  state?: string;
  /** The account (its id) or key group (`entryId`) whose details are open. */
  open?: string;
  /** The provider whose card a link brings into view. */
  provider?: string;
};

/** The accounts page, narrowed, with a row open or a provider's card shown. */
export function accountsHref(view: ListView = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(view)) if (value) query.set(key, value);
  return `#accounts${query.size ? `?${query}` : ""}`;
}

/** The first 8 accounts whose name holds every word of `search`; none before two characters. */
export function findAccounts(list: Credential[], search: string): Credential[] {
  if (search.trim().length < 2) return [];
  return list.filter((a) => matchesWords([credName(a)], search)).slice(0, 8);
}

/** What the tab's quota checker knows about an account, as accountRow reads it. */
type QuotaView = {
  limits: (a: Credential) => Limits;
  hasSource: (a: Credential) => boolean;
};

/** Every account, soonest weekly reset first, then by name. */
export function toRows(list: Credential[], quota: QuotaView, now: number): Row[] {
  const collator = new Intl.Collator();
  return list
    .map((a) => ({
      key: rowKey(a),
      id: rowId(a),
      account: a,
      provider: provider(a),
      name: credName(a),
      view: accountRow(a, quota.limits(a), quota.hasSource(a), now),
      buckets: buckets(a),
    }))
    .sort((x, y) => x.view.next - y.view.next || collator.compare(x.name, y.name));
}
