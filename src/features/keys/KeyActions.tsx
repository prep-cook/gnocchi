import { useState } from "react";
import { useClipboard } from "@astryxdesign/core/hooks";
import { Button } from "@astryxdesign/core/Button";
import { Icon, type IconProps } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { HStack } from "@astryxdesign/core/Layout";
import { Spinner } from "@astryxdesign/core/Spinner";
import { ActionMenu } from "../../components/ActionMenu.tsx";
import { RowAction } from "../../components/RowActions.tsx";
import { useAction } from "../../app/useAction.ts";
import { icons } from "../../components/icons.ts";
import { revealClientKey, type ClientKey } from "../../lib/api/clientKeys.ts";
import { t } from "../../lib/i18n.ts";
import { notify } from "../../lib/notify.ts";

/** A key shown in full; it belongs to the revision it was read from. */
export type Revealed = { rev: number; key: string };

/** Copy and Show share one request at a time: the one that runs spins, the other waits. */
function useReveal() {
  const action = useAction("keys");
  const [running, setRunning] = useState<"copy" | "show">("copy");
  return {
    run: (which: typeof running, work: () => Promise<unknown>) =>
      void action.run(async () => {
        setRunning(which);
        await work();
      }),
    state: (which: typeof running) => ({
      isLoading: action.busy && running === which,
      isDisabled: action.busy && running !== which,
    }),
  };
}

/** A row's two everyday actions, then the rest: in the open, or on a narrow table in a menu. */
export function KeyActions({
  resource,
  name,
  isShown,
  isNarrow,
  onShow,
  onSetUp,
  onRename,
  onRevoke,
}: {
  resource: ClientKey;
  /** What the key is called, as `keyName` says it. */
  name: string;
  isShown: boolean;
  isNarrow: boolean;
  /** No value masks the key again. */
  onShow: (value?: Revealed) => void;
  onSetUp: () => void;
  onRename: () => void;
  onRevoke: () => void;
}) {
  const { copy, isCopied } = useClipboard();
  const copyIcon = <Icon icon={isCopied ? "check" : "copy"} size="sm" />;
  const { run, state } = useReveal();
  const copyKey = () =>
    run("copy", async () => {
      const ok = await copy(await revealClientKey(resource.id));
      notify(ok ? "success" : "error", ok ? t("keys.row.copied") : t("keys.row.copyFailed"));
    });
  const toggle = () => {
    if (isShown) return onShow();
    run("show", async () => onShow({ rev: resource.rev, key: await revealClientKey(resource.id) }));
  };
  const show = {
    label: isShown ? t("keys.row.hide") : t("keys.row.show"),
    icon: isShown ? icons.hide : icons.show,
    onClick: toggle,
    ...state("show"),
  };
  const rename = { label: t("keys.row.rename"), icon: icons.edit, onClick: onRename };
  const revoke = { label: t("keys.row.revoke"), icon: icons.delete, onClick: onRevoke };
  return (
    <HStack gap={2} hAlign="end" vAlign="center" wrap="nowrap">
      {isNarrow ? (
        <IconButton
          label={t("keys.row.copyKey", { key: name })}
          variant="ghost"
          size="sm"
          icon={copyIcon}
          {...state("copy")}
          onClick={copyKey}
        />
      ) : (
        <Button
          label={t("keys.row.copyKey", { key: name })}
          variant="ghost"
          size="sm"
          icon={copyIcon}
          {...state("copy")}
          onClick={copyKey}
        >
          {t("keys.row.copy")}
        </Button>
      )}
      <Button
        label={t("app.row.action", { action: t("use.page.title"), name })}
        icon={<Icon icon={icons.terminal} size="sm" />}
        size="sm"
        onClick={onSetUp}
      >
        {t("use.page.title")}
      </Button>
      <OtherActions name={name} isNarrow={isNarrow} actions={[show, rename, revoke]} />
    </HStack>
  );
}

type Other = {
  label: string;
  icon: IconProps["icon"];
  onClick: () => void;
  isLoading?: boolean;
  isDisabled?: boolean;
};

/** Show, rename and revoke: in the open, or on a narrow table in a menu. */
function OtherActions({
  name,
  isNarrow,
  actions,
}: {
  name: string;
  isNarrow: boolean;
  actions: Other[];
}) {
  if (isNarrow) {
    const running = actions.find((action) => action.isLoading);
    const items = actions.map(({ label, icon, onClick, isDisabled, isLoading }) => ({
      label,
      icon,
      onClick,
      isDisabled: isDisabled || isLoading,
    }));
    return (
      <ActionMenu
        label={t("keys.row.menu", { key: name })}
        size="sm"
        icon={running && <Spinner size="sm" aria-label={running.label} />}
        // Revoke, the last, stands apart.
        items={[...items.slice(0, -1), { type: "divider" }, ...items.slice(-1)]}
      />
    );
  }
  return (
    <HStack wrap="nowrap">
      {actions.map((action, at) => (
        // By place: Show turns into Hide and stays the same button, with its focus.
        <RowAction key={at} {...action} name={name} />
      ))}
    </HStack>
  );
}
