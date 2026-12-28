import type { ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, Layout, LayoutContent, LayoutFooter, StackItem } from "@astryxdesign/core/Layout";
import { t } from "../lib/i18n.ts";
import { layout } from "../themes/site/layout.ts";

/** A dialog's title row; while a write is on its way the close control is busy instead. */
export function FormDialogHeader({
  title,
  subtitle,
  busy,
  busyLabel = t("app.dialog.closeWhileSaving"),
  hasDivider,
  onClose,
}: {
  title: string;
  subtitle?: ReactNode;
  busy: boolean;
  busyLabel?: string;
  hasDivider?: boolean;
  onClose: () => void;
}) {
  if (!busy)
    return (
      <DialogHeader
        title={title}
        subtitle={subtitle}
        hasDivider={hasDivider}
        onOpenChange={(open) => !open && onClose()}
      />
    );
  return (
    <DialogHeader
      title={title}
      subtitle={subtitle}
      hasDivider={hasDivider}
      endContentEdgeCompensation="all"
      endContent={
        <Button
          variant="ghost"
          isIconOnly
          isLoading
          label={busyLabel}
          tooltip={busyLabel}
          icon={<Icon icon="close" color="inherit" />}
        />
      }
    />
  );
}

/**
 * A form in a dialog: title, the fields, Cancel at the start and the primary action at the end. A
 * write cannot be called back once sent, so while `busy` nothing closes it: Cancel is disabled and
 * the primary action shows the busy state, as it does while `isSubmitWaiting`, for a read the write
 * depends on.
 */
export function FormDialog({
  title,
  submitLabel,
  busy,
  isSubmitWaiting = false,
  isDestructive = false,
  second,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  submitLabel: string;
  busy: boolean;
  isSubmitWaiting?: boolean;
  /** The primary action destroys something, and looks it. */
  isDestructive?: boolean;
  /** Another action beside the primary one; destructive where the primary one is the safe choice. */
  second?: { label: string; isBusy: boolean; isDestructive?: boolean; onPress: () => void };
  onSubmit: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const close = () => !busy && onClose();
  return (
    <Dialog
      isOpen
      onOpenChange={(open) => !open && close()}
      width={layout.formDialog}
      purpose="form"
    >
      <Layout
        height="fill"
        padding={4}
        defaultHasDividers
        header={<FormDialogHeader title={title} busy={busy} hasDivider={false} onClose={close} />}
        content={<LayoutContent>{children}</LayoutContent>}
        footer={
          <LayoutFooter>
            <HStack gap={2}>
              <StackItem size="fill">
                <Button
                  label={t("app.dialog.cancel")}
                  variant="secondary"
                  isDisabled={busy}
                  onClick={close}
                />
              </StackItem>
              {second && (
                <Button
                  label={second.label}
                  variant={second.isDestructive ? "destructive" : "secondary"}
                  isLoading={second.isBusy}
                  onClick={second.onPress}
                />
              )}
              <Button
                label={submitLabel}
                variant={isDestructive ? "destructive" : "primary"}
                isLoading={(busy && !second?.isBusy) || isSubmitWaiting}
                onClick={onSubmit}
              />
            </HStack>
          </LayoutFooter>
        }
      />
    </Dialog>
  );
}
