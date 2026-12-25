// The header's controls: the application log's "⋯" menu, with clearing behind a question, and
// pause for the two tabs that update by themselves.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { MoreMenu } from "@astryxdesign/core/MoreMenu";
import { useAction } from "../../app/useAction.ts";
import { useAvailable } from "../../app/useAvailable.ts";
import { icons } from "../../components/icons.ts";
import { clearLogs } from "../../lib/api/logs.ts";
import { routes } from "../../lib/api/routes.ts";
import { t } from "../../lib/i18n.ts";
import { logKeys } from "./queries.ts";

export function LogMenu({ showsOwn, onToggleOwn }: { showsOwn: boolean; onToggleOwn: () => void }) {
  const client = useQueryClient();
  const action = useAction("logs");
  const isAvailable = useAvailable();
  const canClear = isAvailable(routes.clearLogs) && isAvailable(routes.readLogs);
  const [isAsking, setAsking] = useState(false);
  const clear = async () => {
    await clearLogs();
    void client.resetQueries({ queryKey: logKeys.tail });
    void client.invalidateQueries({ queryKey: logKeys.requests });
    void client.invalidateQueries({ queryKey: logKeys.errors });
  };
  return (
    <>
      <MoreMenu
        label={t("app.list.moreActions")}
        alignment="end"
        items={[
          {
            label: showsOwn ? t("logs.own.hide") : t("logs.own.show"),
            icon: icons.show,
            onClick: onToggleOwn,
          },
          { type: "divider" },
          {
            label: t("logs.clear.button"),
            icon: icons.delete,
            isDisabled: !canClear,
            onClick: () => setAsking(true),
          },
        ]}
      />
      {isAsking && (
        <AlertDialog
          isOpen
          onOpenChange={(open) => !open && !action.busy && setAsking(false)}
          title={t("logs.clear.title")}
          description={t("logs.clear.description")}
          actionLabel={t("logs.clear.action")}
          cancelLabel={t("logs.clear.cancel")}
          isActionLoading={action.busy}
          onAction={async () => {
            if (await action.run(clear, t("logs.clear.done"))) setAsking(false);
          }}
        />
      )}
    </>
  );
}

export function PauseButton({ isPaused, onToggle }: { isPaused: boolean; onToggle: () => void }) {
  return (
    <Button
      label={isPaused ? t("logs.follow.resume") : t("logs.follow.pause")}
      icon={<Icon icon={isPaused ? icons.resume : icons.pause} size="sm" />}
      onClick={onToggle}
    />
  );
}
