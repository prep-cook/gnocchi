import { useState } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { CodeBlock } from "@astryxdesign/core/CodeBlock";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { ConfirmDialog } from "../../components/ConfirmDialog.tsx";
import { FormDialog } from "../../components/FormDialog.tsx";
import { SaveKey } from "../../components/SaveKey.tsx";
import { t } from "../../lib/i18n.ts";
import { diffText, locksOut, removesHost, type Change } from "./settings.ts";

const dotted = (c: Change) => c.setting.path.replaceAll("/", ".");

/** What Save writes, as a diff, which of it waits for a restart, and whether it shuts this tab out. */
export function ReviewDialog({
  pending,
  busy,
  onSave,
  onDiscard,
  onClose,
}: {
  pending: readonly Change[];
  busy: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onClose: () => void;
}) {
  const [isDiscarding, setDiscarding] = useState(false);
  const restart = pending.filter((c) => c.setting.restart).map(dotted);
  return (
    <FormDialog
      title={t("config.review.title")}
      submitLabel={t("config.review.save", { count: pending.length })}
      busy={busy}
      onSubmit={onSave}
      onClose={onClose}
    >
      <SaveKey onSave={busy ? undefined : onSave} />
      <VStack gap={4}>
        {restart.length > 0 && (
          <Banner
            status="warning"
            title={t("config.review.restart", { keys: restart.join(", ") })}
          />
        )}
        {locksOut(pending, location.host) && (
          <Banner status="warning" title={t("config.review.lockout", { host: location.host })} />
        )}
        {!locksOut(pending, location.host) && removesHost(pending) && (
          <Banner status="warning" title={t("config.review.proxyLockout")} />
        )}
        <CodeBlock
          code={diffText(pending, t("config.review.unset"))}
          language="yaml"
          isDiff
          hasCopyButton={false}
          width="100%"
        />
        <HStack hAlign="end">
          <Button
            label={t("config.review.discard")}
            variant="ghost"
            isDisabled={busy}
            onClick={() => setDiscarding(true)}
          />
        </HStack>
      </VStack>
      <ConfirmDialog
        isOpen={isDiscarding}
        onOpenChange={setDiscarding}
        title={t("app.unsaved.title")}
        description={t("config.review.discardHint")}
        actionLabel={t("app.unsaved.discard")}
        cancelLabel={t("app.unsaved.keep")}
        onAction={onDiscard}
      />
    </FormDialog>
  );
}
