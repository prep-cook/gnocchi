// The live requests: what this page took off the usage queue, newest first.
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { pixel, proportional, type TableColumn } from "@astryxdesign/core/Table";
import { icons } from "../../components/icons.ts";
import { NoMatch } from "../../components/Narrowed.tsx";
import { providerIcon } from "../../components/ProviderIcon.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import { SettingOff } from "../../components/SettingOff.tsx";
import { StateText } from "../../components/Titled.tsx";
import { WindowedTable } from "../../components/WindowedTable.tsx";
import { t } from "../../lib/i18n.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { argOf, type LiveRequest } from "./live.ts";
import type { useLiveRequests } from "./useLiveRequests.ts";
import { clock, count, number, OpenLink, resultOf, seconds } from "./words.tsx";

type HrefOf = (arg: string) => string;

function columnsOf(isPhone: boolean, hrefOf: HrefOf): TableColumn<LiveRequest>[] {
  const link = (r: LiveRequest) => (
    <OpenLink arg={argOf(r)} href={hrefOf(argOf(r))} label={r.model} />
  );
  if (isPhone)
    return [
      {
        key: "model",
        header: t("logs.columns.summary"),
        width: proportional(1),
        renderCell: (r) => {
          const [state, result] = resultOf(r);
          return (
            <VStack gap={1}>
              {link(r)}
              <StateText state={state}>
                {t("logs.live.line", { result, time: clock(r.at), latency: seconds(r.latency) })}
              </StateText>
            </VStack>
          );
        },
      },
    ];
  return [
    {
      key: "time",
      header: t("logs.columns.time"),
      width: pixel(layout.columns.count),
      renderCell: (r) => number(clock(r.at)),
    },
    {
      key: "model",
      header: t("logs.columns.model"),
      width: proportional(1),
      renderCell: (r) => (
        <HStack gap={2} vAlign="center">
          <Icon icon={providerIcon(r.provider)} size="sm" />
          {link(r)}
        </HStack>
      ),
    },
    {
      key: "status",
      header: t("logs.columns.result"),
      width: pixel(layout.columns.rate),
      renderCell: (r) => {
        const [state, result] = resultOf(r);
        return <StateText state={state}>{result}</StateText>;
      },
    },
    {
      key: "latency",
      header: t("logs.columns.latency"),
      width: pixel(layout.columns.count),
      align: "end",
      renderCell: (r) => number(seconds(r.latency)),
    },
    {
      key: "input",
      header: t("logs.columns.input"),
      width: pixel(layout.columns.tokens),
      align: "end",
      renderCell: (r) => number(count(r.input)),
    },
    {
      key: "output",
      header: t("logs.columns.output"),
      width: pixel(layout.columns.tokens),
      align: "end",
      renderCell: (r) => number(count(r.output)),
    },
  ];
}

export function LiveRequests({
  live,
  shown,
  isOff,
  isPhone,
  canStart,
  onStart,
  hrefOf,
  onClear,
}: {
  live: ReturnType<typeof useLiveRequests>;
  shown: LiveRequest[];
  isOff: boolean;
  isPhone: boolean;
  canStart: boolean;
  onStart: () => void;
  hrefOf: HrefOf;
  onClear: (() => void) | undefined;
}) {
  const icon = <Icon icon={icons.live} size="lg" />;
  const empty = () => {
    if (live.requests.length) return <NoMatch title={t("logs.empty.noMatch")} onClear={onClear} />;
    if (isOff)
      return (
        <SettingOff
          icon={icons.live}
          title={t("logs.live.settingOff")}
          headingLevel={roles.heading.section}
        />
      );
    if (live.isStarted)
      return (
        <EmptyState
          icon={icon}
          title={t("logs.live.waiting")}
          description={t("logs.live.waitingDescription")}
          headingLevel={roles.heading.section}
        />
      );
    return (
      <EmptyState
        icon={icon}
        title={t("logs.live.off")}
        description={canStart ? t("logs.live.offDescription") : t("app.read.unavailable")}
        headingLevel={roles.heading.section}
        actions={
          canStart && (
            <Button
              label={t("logs.live.start")}
              icon={<Icon icon={icons.resume} size="sm" />}
              onClick={onStart}
            />
          )
        }
      />
    );
  };
  return (
    <>
      {live.failure !== null && (
        <ReadError error={live.failure} what={t("logs.live.what")} retry={onStart} />
      )}
      {(live.requests.length > 0 || live.failure === null) && (
        <WindowedTable
          rows={shown}
          empty={empty()}
          keyOf={(r) => `${r.seq}`}
          columns={columnsOf(isPhone, hrefOf)}
          isTwoLines={isPhone}
        />
      )}
    </>
  );
}
