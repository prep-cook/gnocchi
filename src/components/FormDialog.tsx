import { useEffect, useRef, type ReactNode } from "react";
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

function CancelButton({
  label,
  hasFirstFocus,
  isDisabled,
  onClick,
}: {
  label: string;
  hasFirstFocus: boolean;
  isDisabled: boolean;
  onClick: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!hasFirstFocus) return;
    // After the dialog has put the focus on its own first control.
    const frame = requestAnimationFrame(() => button.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [hasFirstFocus]);
  return (
    <Button
      ref={button}
      label={label}
      variant="secondary"
      isDisabled={isDisabled}
      onClick={onClick}
    />
  );
}

type FormDialogProps = {
  title: string;
  submitLabel: string;
  busy: boolean;
  isSubmitWaiting?: boolean;
  isSubmitDisabled?: boolean;
  /** The primary action destroys something, and looks it. */
  isDestructive?: boolean;
  /** Cancel has the first focus, as in an `AlertDialog`: for a question with a field. */
  hasCancelFocus?: boolean;
  /** False where nothing is asked, and the primary action only closes the dialog. */
  hasCancel?: boolean;
  /** "Close" where the dialog stays after its action, so that nothing is left to cancel. */
  cancelLabel?: string;
  /** Another action beside the primary one; destructive where the primary one is the safe choice. */
  second?: { label: string; isBusy: boolean; isDestructive?: boolean; onPress: () => void };
  onSubmit: () => void;
  onClose: () => void;
  children: ReactNode;
};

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
  isSubmitDisabled = false,
  isDestructive = false,
  hasCancelFocus = false,
  hasCancel = true,
  cancelLabel = t("app.dialog.cancel"),
  second,
  onSubmit,
  onClose,
  children,
}: FormDialogProps) {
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
                {hasCancel && (
                  <CancelButton
                    label={cancelLabel}
                    hasFirstFocus={hasCancelFocus}
                    isDisabled={busy}
                    onClick={close}
                  />
                )}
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
                isDisabled={isSubmitDisabled}
                onClick={onSubmit}
              />
            </HStack>
          </LayoutFooter>
        }
      />
    </Dialog>
  );
}
