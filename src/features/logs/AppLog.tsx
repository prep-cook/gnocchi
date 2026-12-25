// The application log's lines, newest first.
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Icon } from "@astryxdesign/core/Icon";
import { VStack } from "@astryxdesign/core/Layout";
import { pixel, proportional, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { icons } from "../../components/icons.ts";
import { LoadingTable } from "../../components/loadingRows.tsx";
import { NoMatch } from "../../components/Narrowed.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import { SettingOff } from "../../components/SettingOff.tsx";
import { WindowedTable } from "../../components/WindowedTable.tsx";
import { t } from "../../lib/i18n.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { argOfLine, shortTime, type LogLine } from "./lines.ts";
import type { useLogTail } from "./queries.ts";
import { Level, number, OpenLink } from "./words.tsx";

function columnsOf(isPhone: boolean, hrefOf: (arg: string) => string): TableColumn<LogLine>[] {
  const time = (l: LogLine) => shortTime(l.parsed?.time ?? "");
  const link = (l: LogLine) => (
    <OpenLink arg={argOfLine(l)} href={hrefOf(argOfLine(l))} label={l.parsed?.message ?? l.text} />
  );
  const message = {
    key: "message",
    header: t("logs.columns.message"),
    width: proportional(1),
  };
  if (isPhone)
    return [
      {
        ...message,
        renderCell: (l) => (
          <VStack gap={1}>
            {link(l)}
            <Level level={l.parsed?.level} time={time(l)} />
          </VStack>
        ),
      },
    ];
  return [
    {
      key: "time",
      header: t("logs.columns.serverTime"),
      width: pixel(layout.columns.date),
      renderCell: (l) => number(time(l)),
    },
    {
      key: "level",
      header: t("logs.columns.level"),
      width: pixel(layout.columns.count),
      renderCell: (l) => <Level level={l.parsed?.level} />,
    },
    { ...message, renderCell: link },
    {
      key: "request",
      header: t("logs.columns.request"),
      width: pixel(layout.columns.requestId),
      renderCell: (l) => <Text>{l.parsed?.requestId}</Text>,
    },
  ];
}

export function AppLog({
  tail,
  shown,
  isOff,
  isPhone,
  hrefOf,
  onClear,
}: {
  tail: ReturnType<typeof useLogTail>;
  shown: LogLine[];
  isOff: boolean;
  isPhone: boolean;
  hrefOf: (arg: string) => string;
  onClear: (() => void) | undefined;
}) {
  if (isOff)
    return (
      <SettingOff
        icon={icons.logs}
        title={t("logs.app.settingOff")}
        headingLevel={roles.heading.section}
      />
    );
  const columns = columnsOf(isPhone, hrefOf);
  const kept = tail.data?.lines.length;
  return (
    <>
      {/* A failed poll keeps the lines it had. */}
      {tail.isError && (
        <ReadError error={tail.error} what={t("logs.app.what")} retry={() => void tail.refetch()} />
      )}
      {kept === undefined ? (
        !tail.isError && (
          <LoadingTable
            label={t("app.read.loading", { what: t("logs.app.what") })}
            columns={columns}
            lines={isPhone ? 2 : 1}
          />
        )
      ) : !kept ? (
        <EmptyState
          icon={<Icon icon={icons.logs} size="lg" />}
          title={t("logs.app.empty")}
          headingLevel={roles.heading.section}
        />
      ) : !shown.length ? (
        <NoMatch title={t("logs.empty.noMatch")} onClear={onClear} />
      ) : (
        <WindowedTable
          rows={shown}
          keyOf={(l) => `${l.key}`}
          columns={columns}
          isTwoLines={isPhone}
        />
      )}
    </>
  );
}
