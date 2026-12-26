// A row's actions in the open: icon buttons that name the row, with their word in a tooltip.
import {
  Fragment,
  useEffect,
  useState,
  type ReactNode,
  type Ref,
  type SyntheticEvent,
} from "react";
import { Icon, type IconProps } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { HStack } from "@astryxdesign/core/Layout";
import { t } from "../lib/i18n.ts";
import { layout } from "../themes/site/layout.ts";
import { roles } from "../themes/site/roles.ts";
import { LEAVE_MS } from "./useIsPresent.ts";

type RowActionProps = {
  /** What is done, as the tooltip says it. */
  label: string;
  /** What it is done to. */
  name: string;
  icon: IconProps["icon"];
  onClick: () => void;
  isDisabled?: boolean;
  isLoading?: boolean;
  ref?: Ref<HTMLButtonElement>;
};

export function RowAction({ label, name, icon, ...button }: RowActionProps) {
  // A tooltip once shown stays in the page as a popover, and password managers count each one. It
  // is taken down once the button is neither hovered nor focused, and put back unshown.
  const [isSpent, setSpent] = useState(false);
  // Back only once the page stands without it: in one render the two would cancel out.
  useEffect(() => {
    if (!isSpent) return;
    const back = setTimeout(() => setSpent(false));
    return () => clearTimeout(back);
  }, [isSpent]);
  const rest = ({ currentTarget }: SyntheticEvent) => {
    // The library draws a shown tooltip elsewhere in the page; with none there, none is left.
    if (!document.querySelector("[role=tooltip]")) return;
    setTimeout(() => {
      if (!currentTarget.matches(":hover, :focus-within")) setSpent(true);
    }, LEAVE_MS);
  };
  // Heard around the button: the library drops a caller's pointer handlers on a disabled one.
  return (
    <HStack width={layout.rowControl} onPointerLeave={rest} onBlur={rest}>
      <IconButton
        {...button}
        label={t("app.row.action", { action: label, name })}
        tooltip={isSpent ? undefined : label}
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
