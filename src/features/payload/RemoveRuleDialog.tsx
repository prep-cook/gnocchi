import { useState, type RefObject } from "react";
import { ConfirmDialog } from "../../components/ConfirmDialog.tsx";
import { t } from "../../lib/i18n.ts";
import type { RuleRow } from "./rules.ts";
import { modelNames } from "./words.ts";

/**
 * Names the rule by its models. The last rule stays named while the dialog closes, and
 * while the removal is on its way the dialog stays open and busy.
 */
export function RemoveRuleDialog({
  dialogRef,
  target,
  busy,
  onConfirm,
  onClose,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  target: RuleRow | null;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const [named, setNamed] = useState(target);
  if (target && target !== named) setNamed(target);
  return (
    <ConfirmDialog
      ref={dialogRef}
      isOpen={target !== null}
      onOpenChange={(open) => !open && !busy && onClose()}
      title={t("payload.remove.title")}
      description={t("payload.remove.description", { models: named ? modelNames(named.rule) : "" })}
      actionLabel={t("payload.remove.action")}
      cancelLabel={t("app.dialog.cancel")}
      isActionLoading={busy}
      onAction={onConfirm}
    />
  );
}
