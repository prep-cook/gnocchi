// The menu behind a "⋯" button. The library keeps a closed menu in the page, which makes long tables
// slow and is counted by password managers (useIsPresent.ts); here only the button is, until it is
// pressed for the first time.
import { useEffect, useRef, useState, type RefCallback } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { MoreMenu, type MoreMenuProps } from "@astryxdesign/core/MoreMenu";

type ActionMenuProps = Pick<MoreMenuProps, "alignment" | "size" | "variant" | "icon" | "items"> & {
  label: string;
  ref?: RefCallback<HTMLButtonElement>;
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
      onKeyDown={(event) => {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        setWanted(true);
      }}
    />
  );
}

/**
 * Opens after it is mounted: a menu that is mounted open does not take the focus. Its button has the
 * focus first, as the pressed one had, so the library knows where to give it back.
 */
function OpenedMenu({ ref, ...props }: ActionMenuProps) {
  const [isOpen, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    button.current?.focus();
    const frame = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <MoreMenu
      ref={(node) => {
        button.current = node;
        ref?.(node);
      }}
      alignment="end"
      {...props}
      isMenuOpen={isOpen}
      onOpenChange={setOpen}
    />
  );
}
