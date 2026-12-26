import { useClipboard } from "@astryxdesign/core/hooks";
import { Button } from "@astryxdesign/core/Button";
import { Icon, type IconProps } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { HStack } from "@astryxdesign/core/Layout";
import { ActionMenu } from "../../components/ActionMenu.tsx";
import { RowAction } from "../../components/RowActions.tsx";
import { useAction } from "../../app/useAction.ts";
import { icons } from "../../components/icons.ts";
import { revealClientKey, type ClientKey } from "../../lib/api/clientKeys.ts";
import { t } from "../../lib/i18n.ts";
import { notify } from "../../lib/notify.ts";

/** A key shown in full; it belongs to the revision it was read from. */
export type Revealed = { rev: number; key: string };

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
  const action = useAction("keys");
  const { copy, isCopied } = useClipboard();
  const copyIcon = <Icon icon={isCopied ? "check" : "copy"} size="sm" />;
  const copyKey = () =>
    void action.run(async () => {
      const ok = await copy(await revealClientKey(resource.id));
      notify(ok ? "success" : "error", ok ? t("keys.row.copied") : t("keys.row.copyFailed"));
    });
  const toggle = () => {
    if (isShown) return onShow();
    void action.run(async () =>
      onShow({ rev: resource.rev, key: await revealClientKey(resource.id) }),
    );
  };
  const show = {
    label: isShown ? t("keys.row.hide") : t("keys.row.show"),
    icon: isShown ? icons.hide : icons.show,
    onClick: toggle,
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
          isLoading={action.busy}
          onClick={copyKey}
        />
      ) : (
        <Button
          label={t("keys.row.copy")}
          variant="ghost"
          size="sm"
          icon={copyIcon}
          isLoading={action.busy}
          onClick={copyKey}
        />
      )}
      <Button
        label={t("use.page.title")}
        icon={<Icon icon={icons.terminal} size="sm" />}
        size="sm"
        onClick={onSetUp}
      />
      <OtherActions name={name} isNarrow={isNarrow} actions={[show, rename, revoke]} />
    </HStack>
  );
}

type Other = { label: string; icon: IconProps["icon"]; onClick: () => void };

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
  if (isNarrow)
    return (
      <ActionMenu
        label={t("keys.row.menu", { key: name })}
        size="sm"
        // Revoke, the last, stands apart.
        items={[...actions.slice(0, -1), { type: "divider" }, ...actions.slice(-1)]}
      />
    );
  return (
    <HStack wrap="nowrap">
      {actions.map((action) => (
        <RowAction key={action.label} {...action} name={name} />
      ))}
    </HStack>
  );
}
