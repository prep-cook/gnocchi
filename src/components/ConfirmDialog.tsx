import { AlertDialog, type AlertDialogProps } from "@astryxdesign/core/AlertDialog";
import { useIsPresent } from "./useIsPresent.ts";

/** The library's alert dialog, in the page only while it is asked. */
export function ConfirmDialog(props: AlertDialogProps) {
  return useIsPresent(props.isOpen) ? <AlertDialog {...props} /> : null;
}
