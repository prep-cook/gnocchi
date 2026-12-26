// "/" puts the focus into the page's own search field.
import { useEffect } from "react";

/** The search stands in the page's head (PageFrame), after the tabs. */
const pageSearch =
  "[data-page-head] input:not([type=hidden], [type=checkbox], [type=radio], [type=file])";

/** Where a typed character is the control's own: a field, and a list that finds by typing. */
const takesText = [
  "input:not([type=checkbox], [type=radio])",
  "textarea",
  "select",
  "[contenteditable]:not([contenteditable=false])",
  "[role=combobox]",
  "[role=listbox]",
  "[role=menu]",
].join();

type Press = Pick<
  KeyboardEvent,
  "key" | "ctrlKey" | "metaKey" | "altKey" | "isComposing" | "keyCode" | "defaultPrevented"
>;

/** Whether the press is this shortcut. Shift is let through: some keyboards type "/" with it. */
export function opensSearch(
  event: Press,
  focused: Pick<Element, "closest"> | null,
  isDialogOpen: boolean,
) {
  if (event.key !== "/" || event.defaultPrevented || isDialogOpen) return false;
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  // keyCode 229 is an IME's key in older Safari, which does not set isComposing.
  if (event.isComposing || event.keyCode === 229) return false;
  return !focused?.closest(takesText);
}

export function useSearchKey() {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const isDialogOpen = document.querySelector("dialog[open]") !== null;
      if (!opensSearch(event, document.activeElement, isDialogOpen)) return;
      const field = document.querySelector<HTMLInputElement>(pageSearch);
      if (!field) return;
      event.preventDefault();
      field.focus();
      field.select();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
}
