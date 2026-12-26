// The dialogs a key group's actions open: its form, and the question before a delete.
import type { useGroupWrites } from "../../app/useGroupWrites.ts";
import { DeleteGroupDialog } from "./DeleteGroupDialog.tsx";
import { GroupDialog } from "./GroupDialog.tsx";

export function GroupDialogs({
  isBusy,
  writes,
}: {
  isBusy: boolean;
  writes: ReturnType<typeof useGroupWrites>;
}) {
  const { editing } = writes;
  return (
    <>
      {editing?.group && (
        <GroupDialog
          key={editing.id}
          family={editing.family}
          stored={editing.group}
          busy={isBusy}
          save={editing.save}
          onClose={writes.closeEdit}
        />
      )}
      <DeleteGroupDialog
        target={writes.deleting}
        busy={isBusy}
        onConfirm={() => void writes.confirmDelete()}
        onClose={writes.cancelDelete}
      />
    </>
  );
}
