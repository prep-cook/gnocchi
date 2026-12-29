// The usage resets of an account, whichever provider grants them.
import type { UsageReset } from "./accountUsage.ts";
import type { Credential } from "./api/credentials.ts";
import { readClaudeResets, spendClaudeReset } from "./claudeResets.ts";
import { newId } from "./clientKeys.ts";
import { listCodexResets, spendCodexReset } from "./codexCredits.ts";
import { accountKey, provider } from "./credentials.ts";
import { isUnclear } from "./providerRequest.ts";

const isClaude = (a: Credential) => provider(a) === "claude";

export async function listResets(a: Credential): Promise<UsageReset[]> {
  if (!isClaude(a)) return listCodexResets(a);
  const { list } = await readClaudeResets(a);
  if (!list) throw new SyntaxError("no resets in the answer");
  return list;
}

/** `organization` is that of a Claude account. */
type Attempt = { id: string; request: string; organization: string };
/** A reset that was sent and may have been carried out; `error` is why that is not known. */
type Unfinished = Attempt & { error: unknown };

/**
 * By account, until the provider has said what came of it: a refusal of another try says nothing
 * about the first. It outlives the dialog, but not the tab.
 */
const unfinished = new Map<string, Unfinished>();
export const unfinishedReset = (a: Credential) => unfinished.get(accountKey(a));

/** Every outcome but `done` used no reset. */
type Outcome = "done" | "nothing" | "gone" | "tooSoon" | "refused";

/**
 * Uses the reset `id`. Another try of an unfinished one sends the same request, so that no second
 * reset is used.
 */
export async function spendReset(a: Credential, id: string, organization = ""): Promise<Outcome> {
  const before = unfinishedReset(a);
  const isRetry = before?.id === id;
  const attempt: Attempt = isRetry ? before : { id, request: newId(), organization };
  try {
    const outcome = isClaude(a)
      ? await spendClaudeReset(a, attempt.organization, id, attempt.request)
      : await spendCodexReset(a, id, attempt.request);
    if (!outcome) throw new SyntaxError("unknown outcome");
    unfinished.delete(accountKey(a));
    // Claude does not tell a reset that the lost request used from one used elsewhere.
    if (outcome === "alreadyUsed") return isRetry ? "done" : "gone";
    return outcome;
  } catch (error) {
    if (isUnclear(error)) unfinished.set(accountKey(a), { ...attempt, error });
    throw error;
  }
}
