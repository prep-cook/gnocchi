import { Button, type ButtonProps } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { icons } from "../components/icons.ts";
import { roles } from "../themes/site/roles.ts";
import { useShortLabel } from "./shortLabel.ts";

/** A page's primary action, which adds one of what the page lists. */
export function AddButton(props: Pick<ButtonProps, "ref" | "label" | "isDisabled" | "onClick">) {
  return (
    <Button
      variant={roles.primaryAction.variant}
      icon={<Icon icon={icons.add} />}
      {...useShortLabel()}
      {...props}
    />
  );
}
