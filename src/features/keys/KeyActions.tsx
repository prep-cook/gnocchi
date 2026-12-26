import { useState, type ReactNode } from "react";
import { useClipboard } from "@astryxdesign/core/hooks";
import { Button } from "@astryxdesign/core/Button";
import { Icon, type IconProps } from "@astryxdesign/core/Icon";
import { HStack } from "@astryxdesign/core/Layout";
import { Spinner } from "@astryxdesign/core/Spinner";
import { ActionMenu } from "../../components/ActionMenu.tsx";
import { RowAction } from "../../components/RowActions.tsx";
import { useAction } from "../../app/useAction.ts";
import { icons } from "../../components/icons.ts";
import { revealClientKey, type ClientKey } from "../../lib/api/clientKeys.ts";
import { t } from "../../lib/i18n.ts";
import { notify } from "../../lib/notify.ts";

/** How the table is drawn at its width: a phone's, without room for words, or whole. */
export type Shape = "narrow" | "tight" | "wide";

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

/**
 * A row's two everyday actions, the switch, then the rest: all in the open, or on a narrow table
 * the switch and a menu.
 */
export function KeyActions({
  resource,
  name,
  isShown,
  shape,
  toggle,
  onShow,
  onSetUp,
  onEdit,
  onRevoke,
}: {
  resource: ClientKey;
  /** What the key is called, as `keyName` says it. */
  name: string;
  isShown: boolean;
  shape: Shape;
  /** The key's on and off switch. */
  toggle: ReactNode;
  /** No value masks the key again. */
  onShow: (value?: Revealed) => void;
  onSetUp: () => void;
  onEdit: () => void;
  onRevoke: () => void;
}) {
  const { copy, isCopied } = useClipboard();
  const { run, state } = useReveal();
  const copyKey = () =>
    run("copy", async () => {
      const ok = await copy(await revealClientKey(resource.id));
      notify(ok ? "success" : "error", ok ? t("keys.row.copied") : t("keys.row.copyFailed"));
    });
  const reveal = () => {
    if (isShown) return onShow();
    run("show", async () => onShow({ rev: resource.rev, key: await revealClientKey(resource.id) }));
  };
  const everyday: [Other, Other] = [
    {
      label: t("keys.row.copy"),
      icon: isCopied ? "check" : "copy",
      onClick: copyKey,
      ...state("copy"),
    },
    { label: t("use.page.title"), icon: icons.terminal, onClick: onSetUp },
  ];
  const others: Other[] = [
    {
      label: isShown ? t("keys.row.hide") : t("keys.row.show"),
      icon: isShown ? icons.hide : icons.show,
      onClick: reveal,
      ...state("show"),
    },
    { label: t("keys.row.edit"), icon: icons.edit, onClick: onEdit },
    { label: t("keys.row.revoke"), icon: icons.delete, onClick: onRevoke },
  ];
  return (
    <HStack gap={2} hAlign="end" vAlign="center" wrap="nowrap">
      {shape === "wide" && <RowButtons name={name} actions={everyday} />}
      {shape === "tight" && <RowIcons name={name} actions={everyday} />}
      {toggle}
      {shape === "narrow" ? (
        <RowMenu name={name} actions={[...everyday, ...others]} />
      ) : (
        <RowIcons name={name} actions={others} />
      )}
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

/** Copy and set up in words, each named with the row. */
function RowButtons({ name, actions: [copy, setUp] }: { name: string; actions: [Other, Other] }) {
  return (
    <>
      <Button
        {...copy}
        label={t("keys.row.copyKey", { key: name })}
        variant="ghost"
        size="sm"
        icon={<Icon icon={copy.icon} size="sm" />}
      >
        {copy.label}
      </Button>
      <Button
        {...setUp}
        label={t("app.row.action", { action: setUp.label, name })}
        size="sm"
        icon={<Icon icon={setUp.icon} size="sm" />}
      >
        {setUp.label}
      </Button>
    </>
  );
}

/** A narrow table's menu; the last action, revoking, stands apart. */
function RowMenu({ name, actions }: { name: string; actions: Other[] }) {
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

function RowIcons({ name, actions }: { name: string; actions: Other[] }) {
  return (
    <HStack wrap="nowrap">
      {actions.map((action, at) => (
        // By place: Show turns into Hide and stays the same button, with its focus.
        <RowAction key={at} {...action} name={name} />
      ))}
    </HStack>
  );
}
