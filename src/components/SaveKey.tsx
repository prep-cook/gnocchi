import { useEffect, useRef } from "react";
import { useHotkeys } from "@astryxdesign/core/hooks";

/**
 * Ctrl/Cmd+S in the dialog this stands in: what the dialog's own save button does. Without `onSave`
 * nothing can be saved now, and the browser's "save page" stays away all the same.
 */
export function SaveKey({ onSave }: { onSave?: () => void }) {
  const latest = useRef(onSave);
  useEffect(() => {
    latest.current = onSave;
  });
  const save = (event: KeyboardEvent) => {
    // A key held down must not go through the review as well. The hotkey also matches with Shift.
    if (event.repeat || event.shiftKey) return;
    const field = document.activeElement;
    // A number field hands over what was typed when it loses the focus, as a press of the button
    // makes it do; the save then sees it.
    if (field instanceof HTMLInputElement) field.blur();
    requestAnimationFrame(() => {
      if (field instanceof HTMLInputElement) field.focus();
      latest.current?.();
    });
  };
  useHotkeys([{ keys: "mod+s", onPress: save, allowInInputs: true }]);
  return null;
}
