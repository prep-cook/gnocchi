// The requests that read or use a Codex account's usage resets and change what its credits are used
// for. Like a quota check, each goes through the server with the account's own token, and only after
// a press.
import { ApiError } from "./api/client.ts";
import type { Credential } from "./api/credentials.ts";
import { callProvider } from "./api/requests.ts";
import { newId } from "./clientKeys.ts";
import { dataOf, usableResets } from "./codexUsage.ts";
import type { Data } from "./json.ts";

const BACKEND = "https://chatgpt.com/backend-api";
const RESETS = `${BACKEND}/wham/rate-limit-reset-credits`;
const SETTING = "can_consume_personal_credits_chatpass";

/** The provider answered with a status that refuses the request. */
export class ProviderRefusal extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`HTTP ${status}`);
    this.status = status;
  }
}

const accountOf = (a: Credential) => a.id_token?.chatgpt_account_id ?? "";

/**
 * What this tab knows of an account is kept under this. A file that is replaced keeps its
 * `auth_index`, while what was known of the account before says nothing of the one it holds now.
 */
export const accountKey = (a: Credential) => `${a.auth_index || a.name} ${accountOf(a)}`;

export function codexHeaders(a: Credential): Record<string, string> {
  const account = accountOf(a);
  return {
    Authorization: "Bearer $TOKEN$",
    "Content-Type": "application/json",
    "User-Agent": "codex-tui/0.149.1",
    ...(account && { "Chatgpt-Account-Id": account }),
  };
}

async function ask(a: Credential, method: string, url: string, body?: Data): Promise<Data> {
  const answer = await callProvider({
    auth_index: a.auth_index,
    method,
    url,
    header: codexHeaders(a),
    ...(body && { data: JSON.stringify(body) }),
  });
  if (answer.status_code < 200 || answer.status_code >= 300)
    throw new ProviderRefusal(answer.status_code);
  const data = dataOf(JSON.parse(answer.body));
  if (!data) throw new SyntaxError("not an object");
  return data;
}

export const listResets = async (a: Credential) => usableResets(await ask(a, "GET", RESETS));

/**
 * Whether a failed request may still have been carried out: no answer came, or none that says so. A
 * refusal below 500, the provider's or the server's, did nothing.
 */
export const isUnclear = (error: unknown) =>
  !(error instanceof ProviderRefusal || error instanceof ApiError) || error.status >= 500;

/** A reset that was sent and may have been carried out; `error` is why that is not known. */
type Unfinished = { id: string; request: string; error: unknown };

/**
 * By account, until the provider has said what came of it: a refusal of another try says nothing
 * about the first. It outlives the dialog, but not the tab.
 */
const unfinished = new Map<string, Unfinished>();
export const unfinishedReset = (a: Credential) => unfinished.get(accountKey(a));

type Outcome = "done" | "nothing" | "noCredit";
const outcomes = new Map<unknown, Outcome>([
  ["reset", "done"],
  ["already_redeemed", "done"],
  ["nothing_to_reset", "nothing"],
  ["no_credit", "noCredit"],
]);

/**
 * Uses one reset. `nothing` and `noCredit` used none. Another try of an unfinished one sends the same
 * request, so that no second reset is used.
 */
export async function spendReset(a: Credential, id: string): Promise<Outcome> {
  const before = unfinishedReset(a);
  const request = before?.id === id ? before.request : newId();
  const body = { redeem_request_id: request, credit_id: id };
  try {
    const outcome = outcomes.get((await ask(a, "POST", `${RESETS}/consume`, body)).code);
    if (!outcome) throw new SyntaxError("unknown outcome");
    unfinished.delete(accountKey(a));
    return outcome;
  } catch (error) {
    if (isUnclear(error)) unfinished.set(accountKey(a), { id, request, error });
    throw error;
  }
}

/** Sets whether credits are used after the limit; the answer is the only place that tells it. */
export async function allowCredits(a: Credential, value: boolean): Promise<boolean> {
  const url = `${BACKEND}/settings/account_user_setting?feature=${SETTING}&value=${value}`;
  const now = (await ask(a, "PATCH", url))[SETTING];
  if (typeof now !== "boolean") throw new SyntaxError("no setting in the answer");
  return now;
}
