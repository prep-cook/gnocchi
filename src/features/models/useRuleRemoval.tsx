import { useState } from "react";
import { ConfirmDialog } from "../../components/ConfirmDialog.tsx";
import { label } from "../../lib/credentials.ts";
import { list, t } from "../../lib/i18n.ts";
import type { RuleRow } from "./modelConfig.ts";

type Asking = { row: RuleRow; done: (removed: boolean) => void };

/** What removing the rule does; `holders` are the groups and keys that lose an exclusion. */
function consequence(row: RuleRow | null, holders: string) {
  if (!row) return "";
  const values = { alias: row.alias ?? "", pattern: row.pattern, family: label(row.channel) };
  if (row.kind === "alias") return t("models.remove.aliasDescription", values);
  return holders
    ? t("models.remove.excludedHolders", { ...values, holders })
    : t("models.remove.excludedDescription", values);
}

/**
 * Removing a rule asks first. `ask` resolves true once the rule is removed, false when the
 * question is cancelled or the write fails; while the write is on its way the dialog stays busy.
 */
export function useRuleRemoval(
  busy: boolean,
  remove: (row: RuleRow) => Promise<boolean>,
  holdersOf: (row: RuleRow) => string[],
) {
  const [asking, setAsking] = useState<Asking | null>(null);
  const [named, setNamed] = useState<RuleRow | null>(null);
  const [holders, setHolders] = useState("");
  // The last rule stays named while the dialog closes.
  if (asking && asking.row !== named) setNamed(asking.row);
  const held = asking?.row.kind === "excluded" ? list(holdersOf(asking.row)) : "";
  if (asking && held !== holders) setHolders(held);
  const close = (removed: boolean) => {
    asking?.done(removed);
    setAsking(null);
  };
  const isAlias = named?.kind === "alias";
  const values = { alias: named?.alias ?? "", pattern: named?.pattern ?? "" };
  const dialog = (
    <ConfirmDialog
      isOpen={asking !== null}
      onOpenChange={(open) => !open && !busy && close(false)}
      title={
        isAlias ? t("models.remove.aliasTitle", values) : t("models.remove.excludedTitle", values)
      }
      description={consequence(named, holders)}
      actionLabel={isAlias ? t("models.remove.aliasAction") : t("models.remove.excludedAction")}
      cancelLabel={t("app.dialog.cancel")}
      isActionLoading={busy}
      onAction={async () => {
        if (!asking || busy) return;
        if (await remove(asking.row)) close(true);
      }}
    />
  );
  return {
    dialog,
    isOpen: asking !== null,
    ask: (row: RuleRow) => new Promise<boolean>((done) => setAsking({ row, done })),
  };
}
