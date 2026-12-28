// What a key's form says at its fields: its own checks and the server's refusals.
import { ApiError } from "../../lib/api/client.ts";
import { t } from "../../lib/i18n.ts";
import { errorText } from "../../lib/serverErrors.ts";
import { refusedField, type Field, type LimitDraft } from "./limits.ts";

export type Problem = { field: Field | "name"; message: string };

export const statusAt = (problem: Problem | null, field: Problem["field"]) =>
  problem?.field === field ? { type: "error" as const, message: problem.message } : undefined;

/** The amounts the server takes: above 0, up to a million dollars, in whole millionths. */
const isAmount = (usd: number) => usd > 0 && usd <= 1e6 && Number(usd.toFixed(6)) === usd;

/** What is wrong with the limits before the server is asked. */
export function limitProblem({ unread, counted, usd, span, date }: LimitDraft): Problem | null {
  // The draft holds the value from before the text, often none, which would be saved as no limit.
  if (unread[0]) return { field: unread[0], message: t("keys.limits.notNumber") };
  if (counted === "usd" && usd !== null && !isAmount(usd))
    return { field: "limit", message: t("keys.limits.costInvalid") };
  // "On a date" without one would be saved as a key that never expires.
  if (span === "date" && !date) return { field: "expiry", message: t("keys.limits.dateRequired") };
  return null;
}

/**
 * Runs a form's write. A refusal of one of the form's `fields` is handed to `show`, to stand there;
 * any other failure is the action's to report. True when the write was stored.
 */
export async function saveForm(
  write: (work: () => Promise<unknown>) => Promise<boolean>,
  work: () => Promise<unknown>,
  fields: readonly Field[],
  show: (problem: Problem) => void,
) {
  let stored = false;
  await write(async () => {
    try {
      await work();
      stored = true;
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      const field = refusedField(error.code, error.pointer);
      if (!field || !fields.includes(field)) throw error;
      const isTaken = error.code === "duplicate_key";
      show({ field, message: isTaken ? t("keys.add.duplicate") : errorText(error) });
    }
  });
  return stored;
}
