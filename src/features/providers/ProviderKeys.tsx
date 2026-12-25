// The API key groups of one provider: one table, with adding and editing in dialogs.
import { useRef, useState, type ReactNode } from "react";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { Table } from "@astryxdesign/core/Table";
import { AddButton } from "../../app/AddButton.tsx";
import { PageFrame } from "../../app/PageFrame.tsx";
import { useAction } from "../../app/useAction.ts";
import { useGroupWrites } from "../../app/useGroupWrites.ts";
import { useKeyEntries } from "../../app/useKeyEntries.ts";
import { icons } from "../../components/icons.ts";
import { LoadingTable } from "../../components/loadingRows.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import { t } from "../../lib/i18n.ts";
import { entryId, type Entry, type Family } from "../../lib/providerGroups.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { DeleteGroupDialog } from "./DeleteGroupDialog.tsx";
import { GroupDialog } from "./GroupDialog.tsx";
import { columnsOf } from "./KeyTable.tsx";

function Dialogs({
  adding,
  onAdded,
  isBusy,
  writes,
}: {
  /** The family whose add form is open. */
  adding: Family | null;
  onAdded: () => void;
  isBusy: boolean;
  writes: ReturnType<typeof useGroupWrites>;
}) {
  const { editing } = writes;
  return (
    <>
      {adding && (
        <GroupDialog
          family={adding}
          busy={isBusy}
          save={(change) => writes.add(adding, change({}))}
          onClose={onAdded}
        />
      )}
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

function ReadErrors({ config, usage }: Pick<ReturnType<typeof useKeyEntries>, "config" | "usage">) {
  return (
    <>
      {config.isError && (
        <ReadError
          error={config.error}
          what={t("providers.page.what")}
          retry={() => void config.refetch()}
        />
      )}
      {usage.isError && (
        <ReadError
          error={usage.error}
          what={t("providers.usage.what")}
          retry={() => void usage.refetch()}
        />
      )}
    </>
  );
}

export function ProviderKeys({
  family,
  title,
  start,
  tabs,
}: {
  family: Family;
  title: string;
  start: ReactNode;
  tabs: ReactNode;
}) {
  const { config, usage, entries, isPending } = useKeyEntries();
  const own = entries?.filter((e) => e.family === family);
  const isNarrow = useMediaQuery(layout.phone);
  const [isAdding, setAdding] = useState(false);
  const addRef = useRef<HTMLButtonElement>(null);
  const action = useAction("providers");
  const writes = useGroupWrites(
    action,
    (_, index) => own?.find((e) => e.index === index)?.name ?? "",
    () => addRef.current?.focus(),
  );
  const columns = columnsOf({ isNarrow, isBusy: action.busy, press: writes.press });
  return (
    <PageFrame
      title={title}
      start={start}
      toolbar={tabs}
      actions={
        <AddButton
          ref={addRef}
          label={t("providers.page.add")}
          isDisabled={!entries}
          onClick={() => setAdding(true)}
        />
      }
    >
      <ReadErrors config={config} usage={usage} />
      {isPending && (
        <LoadingTable
          label={t("app.read.loading", { what: t("providers.page.what") })}
          columns={columns}
          lines={isNarrow ? 2 : 1}
        />
      )}
      {!isPending && own?.length === 0 && (
        <EmptyState
          icon={<Icon icon={icons.keys} size="lg" />}
          title={t("providers.empty.title")}
          headingLevel={roles.heading.section}
        />
      )}
      {!isPending && !!own?.length && (
        <Table<Entry>
          data={own}
          columns={columns}
          idKey={entryId}
          density={roles.table.density}
          dividers="rows"
          textOverflow="truncate"
          hasHover
        />
      )}
      <Dialogs
        adding={isAdding ? family : null}
        onAdded={() => setAdding(false)}
        isBusy={action.busy}
        writes={writes}
      />
    </PageFrame>
  );
}
