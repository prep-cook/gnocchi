// The error logs: one row per file the server kept for a failed request, as listed. Its name opens
// the file in the details.
import { useState } from "react";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Icon } from "@astryxdesign/core/Icon";
import { VStack } from "@astryxdesign/core/Layout";
import { pixel, proportional, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { useAction } from "../../app/useAction.ts";
import { actionsColumn } from "../../components/actionsColumn.tsx";
import { DataTable } from "../../components/DataTable.tsx";
import { icons } from "../../components/icons.ts";
import { NoMatch } from "../../components/Narrowed.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import { RowAction } from "../../components/RowActions.tsx";
import { downloadErrorLog, type ErrorLogFile } from "../../lib/api/logs.ts";
import { saveBlob } from "../../lib/download.ts";
import { t } from "../../lib/i18n.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { filesMatching } from "./lines.ts";
import { useErrorLogs } from "./queries.ts";
import { fileDate, OpenLink } from "./words.tsx";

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

function columnsOf(
  isPhone: boolean,
  hrefOf: (name: string) => string,
  { pending, download }: ReturnType<typeof useDownload>,
): TableColumn<ErrorLogFile>[] {
  const link = (f: ErrorLogFile) => <OpenLink arg={f.name} href={hrefOf(f.name)} label={f.name} />;
  const actions = actionsColumn<ErrorLogFile>((f) => (
    <RowAction
      label={t("logs.errors.download")}
      name={f.name}
      icon={icons.download}
      isLoading={pending === f.name}
      onClick={() => void download(f.name)}
    />
  ));
  const name = { key: "name", header: t("logs.columns.file"), width: proportional(1) };
  if (isPhone)
    return [
      {
        ...name,
        renderCell: (f) => (
          <VStack gap={1}>
            {link(f)}
            <Text type="supporting" color="secondary" hasTabularNumbers>
              {fileDate(f)}
            </Text>
          </VStack>
        ),
      },
      actions,
    ];
  return [
    { ...name, renderCell: link },
    {
      key: "modified",
      header: t("logs.columns.time"),
      width: pixel(layout.columns.date),
      renderCell: fileDate,
    },
    actions,
  ];
}

export function ErrorLogs({
  term,
  isPhone,
  hrefOf,
  onClear,
}: {
  term: string;
  isPhone: boolean;
  hrefOf: (name: string) => string;
  onClear: (() => void) | undefined;
}) {
  const files = useErrorLogs(true);
  const columns = columnsOf(isPhone, hrefOf, useDownload());
  const empty = files.data?.length ? (
    <NoMatch title={t("logs.empty.noMatch")} onClear={onClear} />
  ) : (
    <EmptyState
      icon={<Icon icon={icons.failed} size="lg" />}
      title={t("logs.errors.empty")}
      headingLevel={roles.heading.section}
    />
  );
  return (
    <>
      {/* A failed refresh keeps the files it had. */}
      {files.isError && (
        <ReadError
          error={files.error}
          what={t("logs.errors.what")}
          retry={() => void files.refetch()}
        />
      )}
      {(files.data || !files.isError) && (
        <DataTable<ErrorLogFile>
          rows={files.data && filesMatching(files.data, term)}
          loadingLabel={t("app.read.loading", { what: t("logs.errors.what") })}
          empty={empty}
          columns={columns}
          idKey="name"
          isTwoLines={isPhone}
        />
      )}
    </>
  );
}
