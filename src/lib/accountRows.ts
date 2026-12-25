// Every account as the lists show it (Accounts, Overview), and the status each one is filtered by.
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
  /** Each bucket's span as the server writes it, oldest first. */
  times: string[];
}

export const rowKey = (a: Credential) => `${a.id}\u0000${a.auth_index}`;
const rowId = (a: Credential) => String(a.id || a.name);

/** What the tab's quota checker knows about an account, as accountRow reads it. */
type QuotaView = {
  limits: (a: Credential) => Limits;
  isLive: (a: Credential) => boolean;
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
      view: accountRow(a, quota.limits(a), quota.isLive(a), quota.hasSource(a), now),
      buckets: buckets(a),
      times: (a.recent_requests ?? []).map((b) => b.time),
    }))
    .sort((x, y) => x.view.next - y.view.next || collator.compare(x.name, y.name));
}

/** Why an account cannot serve, as `credState` names it. */
const reasons = [
  "signIn",
  "unavailable",
  "error",
  "limited",
  "cooling",
  "disabled",
  "other",
] as const;

/**
 * The status filter (`show=`): it can serve, it serves with a window near its limit, or a reason.
 * The options partition the accounts: Ready leaves out the Low ones, which also serve.
 */
export const shows = ["ready", "low", ...reasons] as const;
export type Show = (typeof shows)[number];
export const isShow = (value: string | undefined): value is Show => shows.includes(value as Show);

/** The one status an account is listed under; a state this dashboard does not know is "other". */
export const showOf = ({ view }: Pick<Row, "view">): Show =>
  view.low ? "low" : isShow(view.state.state) ? view.state.state : "other";
