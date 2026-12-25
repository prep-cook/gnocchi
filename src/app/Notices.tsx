import { useEffect, useState } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { useToast, type ToastDismissFn } from "@astryxdesign/core/Toast";
import { t } from "../lib/i18n.ts";
import { dismissNotice, onDismissNotice, onNotice, placement, type Notice } from "../lib/notify.ts";

/** Longer than a toast takes to leave. */
const LEAVE_MS = 1000;

/**
 * Shows success, info and error notices as toasts and takes one down on request; PageWarning
 * shows warnings. `onShowing` says whether any toast is up.
 */
export function ToastBridge({ onShowing }: { onShowing: (isShowing: boolean) => void }) {
  const show = useToast();
  useEffect(() => {
    const shown = new Map<number, ToastDismissFn>();
    let leaving: ReturnType<typeof setTimeout> | undefined;
    const stopShowing = onNotice(({ id, level, message, action }) => {
      const where = placement(level);
      if (where.surface !== "toast") return;
      const hide = () => {
        shown.delete(id);
        // The toast is still leaving when it reports that it is hidden.
        leaving = setTimeout(() => shown.size || onShowing(false), LEAVE_MS);
      };
      const press = () => {
        dismissNotice(id);
        action?.run();
      };
      onShowing(true);
      shown.set(
        id,
        show({
          body: message,
          type: where.type,
          isAutoHide: where.autoHide,
          onHide: hide,
          endContent: action && (
            <Button label={action.label} variant="ghost" size="sm" onClick={press} />
          ),
        }),
      );
    });
    const stopDismissing = onDismissNotice((id) => {
      shown.get(id)?.();
      shown.delete(id);
    });
    return () => {
      clearTimeout(leaving);
      stopShowing();
      stopDismissing();
    };
  }, [show, onShowing]);
  return null;
}

/** The latest warning, as a banner above the page. The shell remounts it on every page change. */
export function PageWarning() {
  const [notice, setNotice] = useState<Notice | null>(null);
  useEffect(() => onNotice((n) => placement(n.level).surface === "banner" && setNotice(n)), []);
  if (!notice) return null;
  return (
    <Banner
      key={notice.id}
      status="warning"
      container="section"
      title={notice.message}
      isDismissable
      dismissLabel={t("app.notice.dismiss")}
      onDismiss={() => setNotice(null)}
    />
  );
}
