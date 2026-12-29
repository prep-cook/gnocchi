// A row's actions in the open: icon buttons that name the row, with their word in a tooltip.
import { Fragment, type ReactNode, type Ref } from "react";
import { Icon, type IconProps } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { HStack } from "@astryxdesign/core/Layout";
import { t } from "../lib/i18n.ts";
import { layout } from "../themes/site/layout.ts";
import { roles } from "../themes/site/roles.ts";

type RowActionProps = {
  /** What is done, as the tooltip says it. */
  label: string;
  /** What the tooltip says after the label. */
  tooltip?: string;
  /** What it is done to. */
  name: string;
  icon: IconProps["icon"];
  onClick: () => void;
  isDisabled?: boolean;
  isLoading?: boolean;
  ref?: Ref<HTMLButtonElement>;
};

export function RowAction({ label, tooltip, name, icon, ...button }: RowActionProps) {
  return (
    <HStack width={layout.rowControl}>
      <IconButton
        {...button}
        label={t("app.row.action", { action: label, name })}
        tooltip={tooltip ? `${label} · ${tooltip}` : label}
        variant={roles.rowAction.variant}
        size={roles.rowAction.size}
        icon={<Icon icon={icon} size="sm" />}
      />
    </HStack>
  );
}

/**
 * The actions of a row, each at its own place, so that one action stands under itself in every row;
 * an empty place stays empty.
 */
export function RowActions({ places }: { places: ReactNode[] }) {
  return (
    <HStack hAlign="end" wrap="nowrap">
      {places.map((action, at) => (
        <Fragment key={at}>{action || <HStack width={layout.rowControl} />}</Fragment>
      ))}
    </HStack>
  );
}
