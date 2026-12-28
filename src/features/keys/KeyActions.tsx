import { useState } from "react";
import { useClipboard } from "@astryxdesign/core/hooks";
import type { IconProps } from "@astryxdesign/core/Icon";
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

/** Copies a key and says whether that worked. */
export function useCopyKey() {
  const { copy, isCopied } = useClipboard();
  const copyKey = async (key: string) => {
    const ok = await copy(key);
    notify(ok ? "success" : "error", ok ? t("keys.row.copied") : t("keys.row.copyFailed"));
  };
  return { copyKey, isCopied };
}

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

/** What can be done with a row's key: icons, or on a phone's row a menu. */
export function KeyActions({
  resource,
  name,
  isShown,
  isNarrow,
  onShow,
  onSetUp,
  onEdit,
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
  onEdit: () => void;
  onRevoke: () => void;
}) {
  const { copyKey, isCopied } = useCopyKey();
  const { run, state } = useReveal();
  const reveal = () => {
    if (isShown) return onShow();
    run("show", async () => onShow({ rev: resource.rev, key: await revealClientKey(resource.id) }));
  };
  const actions: Action[] = [
    {
      label: t("keys.row.copy"),
      icon: isCopied ? "check" : "copy",
      onClick: () => run("copy", async () => copyKey(await revealClientKey(resource.id))),
      ...state("copy"),
    },
    { label: t("use.page.title"), icon: icons.terminal, onClick: onSetUp },
    {
      label: isShown ? t("keys.row.hide") : t("keys.row.show"),
      icon: isShown ? icons.hide : icons.show,
      onClick: reveal,
      ...state("show"),
    },
    { label: t("keys.row.edit"), icon: icons.edit, onClick: onEdit },
    { label: t("keys.row.revoke"), icon: icons.delete, onClick: onRevoke },
  ];
  if (isNarrow) return <RowMenu name={name} actions={actions} />;
  return (
    <HStack wrap="nowrap">
      {actions.map((action, at) => (
        // By place: Show turns into Hide and stays the same button, with its focus.
        <RowAction key={at} {...action} name={name} />
      ))}
    </HStack>
  );
}

type Action = {
  label: string;
  icon: IconProps["icon"];
  onClick: () => void;
  isLoading?: boolean;
  isDisabled?: boolean;
};

/** A phone's row's menu; the last action, revoking, stands apart. */
function RowMenu({ name, actions }: { name: string; actions: Action[] }) {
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
      items={[...items.slice(0, -1), { type: "divider" }, ...items.slice(-1)]}
    />
  );
}
