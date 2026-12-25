// The error logs: one row per file the server kept for a failed request, as listed.
import { useState } from "react";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { VStack } from "@astryxdesign/core/Layout";
import { pixel, proportional, Table, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { Timestamp } from "@astryxdesign/core/Timestamp";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { useAction } from "../../app/useAction.ts";
import { icons } from "../../components/icons.ts";
import { LoadingTable } from "../../components/loadingRows.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import { downloadErrorLog, type ErrorLogFile } from "../../lib/api/logs.ts";
import { saveBlob } from "../../lib/download.ts";
import { t } from "../../lib/i18n.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { filesMatching } from "./lines.ts";
import { useErrorLogs } from "./queries.ts";

/** Downloads are reads: they wait for one another, not for the page's writes. */
function useDownload() {
  const { busy, run } = useAction("logs");
  const [pending, setPending] = useState("");
  const download = async (name: string) => {
    if (busy) return;
    setPending(name);
    await run(async () => saveBlob(await downloadErrorLog(name), name));
    setPending("");
  };
  return { pending, download };
}

const date = (f: ErrorLogFile) =>
  f.modified > 0 && <Timestamp value={f.modified} format="date_time" />;
const size = (f: ErrorLogFile) => t("logs.errors.size", { size: f.size / 1024 });

function columnsOf(
  isPhone: boolean,
  { pending, download }: ReturnType<typeof useDownload>,
): TableColumn<ErrorLogFile>[] {
  const actions: TableColumn<ErrorLogFile> = {
    key: "actions",
    header: <VisuallyHidden>{t("logs.columns.actions")}</VisuallyHidden>,
    width: pixel(layout.columns.menu),
    renderCell: (f) => (
      <IconButton
        label={t("logs.errors.download", { name: f.name })}
        variant={roles.rowAction.variant}
        size={roles.rowAction.size}
        icon={<Icon icon={icons.download} size="sm" />}
        isLoading={pending === f.name}
        onClick={() => void download(f.name)}
      />
    ),
  };
  const name = { key: "name", header: t("logs.columns.file"), width: proportional(1) };
  if (isPhone)
    return [
      {
        ...name,
        renderCell: (f) => (
          <VStack gap={1}>
            <Text>{f.name}</Text>
            <Text type="supporting" color="secondary" hasTabularNumbers>
              {date(f)} {size(f)}
            </Text>
          </VStack>
        ),
      },
      actions,
    ];
  return [
    { ...name, renderCell: (f) => <Text>{f.name}</Text> },
    {
      key: "modified",
      header: t("logs.columns.time"),
      width: pixel(layout.columns.date),
      renderCell: date,
    },
    {
      key: "size",
      header: t("logs.columns.size"),
      width: pixel(layout.columns.count),
      align: "end",
      renderCell: (f) => <Text hasTabularNumbers>{size(f)}</Text>,
    },
    actions,
  ];
}

export function ErrorLogs({ term, isPhone }: { term: string; isPhone: boolean }) {
  const files = useErrorLogs(true);
  const columns = columnsOf(isPhone, useDownload());
  if (files.isError)
    return (
      <ReadError
        error={files.error}
        what={t("logs.errors.what")}
        retry={() => void files.refetch()}
      />
    );
  if (!files.data)
    return (
      <LoadingTable
        label={t("app.read.loading", { what: t("logs.errors.what") })}
        columns={columns}
        lines={isPhone ? 2 : 1}
      />
    );
  if (!files.data.length)
    return (
      <EmptyState
        icon={<Icon icon={icons.failed} size="lg" />}
        title={t("logs.errors.empty")}
        headingLevel={roles.heading.section}
      />
    );
  const shown = filesMatching(files.data, term);
  if (!shown.length)
    return <EmptyState title={t("logs.empty.noMatch")} headingLevel={roles.heading.section} />;
  return (
    <Table<ErrorLogFile>
      data={shown}
      columns={columns}
      idKey="name"
      density={roles.table.density}
      dividers="rows"
      textOverflow="truncate"
      hasHover
    />
  );
}
