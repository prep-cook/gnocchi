// What a key's form says at its fields: its own checks and the server's refusals.
import { ApiError } from "../../lib/api/client.ts";
import { t } from "../../lib/i18n.ts";
import { errorText } from "../../lib/serverErrors.ts";
import { refusedField, type Field, type LimitDraft } from "./limits.ts";

export type Problem = { field: Field | "name"; message: string };

export const statusAt = (problem: Problem | null, field: Problem["field"]) =>
  problem?.field === field ? { type: "error" as const, message: problem.message } : undefined;

/** "On a date" without one would be saved as a key that never expires. */
export const dateProblem = ({ span, date }: LimitDraft): Problem | null =>
  span === "date" && !date ? { field: "expiry", message: t("keys.limits.dateRequired") } : null;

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
