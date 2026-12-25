// The menu behind a "⋯" button. The library keeps a closed menu in the page, which makes long tables
// slow and is counted by password managers (useIsPresent.ts); here only the button is, until it is
// pressed for the first time.
import { useEffect, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { MoreMenu, type MoreMenuProps } from "@astryxdesign/core/MoreMenu";

type ActionMenuProps = Pick<
  MoreMenuProps,
  "ref" | "alignment" | "size" | "variant" | "icon" | "items"
> & {
  label: string;
};

export function ActionMenu(props: ActionMenuProps) {
  const [isWanted, setWanted] = useState(false);
  if (isWanted) return <OpenedMenu {...props} />;
  const { ref, label, icon, size, variant = "ghost" } = props;
  return (
    <Button
      ref={ref}
      label={label}
      tooltip={label}
      icon={icon ?? <Icon icon="moreHorizontal" />}
      size={size}
      variant={variant}
      isIconOnly
      aria-haspopup="menu"
      aria-expanded={false}
      onClick={() => setWanted(true)}
    />
  );
}

/** Opens after it is mounted: a menu that is mounted open does not take the focus. */
function OpenedMenu(props: MoreMenuProps) {
  const [isOpen, setOpen] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return <MoreMenu alignment="end" {...props} isMenuOpen={isOpen} onOpenChange={setOpen} />;
}
