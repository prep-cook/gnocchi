// What an open request or line shows in the end panel (a bottom sheet on phones): its facts, and
// the request's log with its download.
import type { ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { useClipboard } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { Link } from "@astryxdesign/core/Link";
import { VStack } from "@astryxdesign/core/Layout";
import { useClientKeys, useCredentials } from "../../app/serverQueries.ts";
import { Details } from "../../components/Details.tsx";
import { icons } from "../../components/icons.ts";
import { StateText } from "../../components/Titled.tsx";
import { accountsHref, rowId } from "../../lib/accountRows.ts";
import { ApiError } from "../../lib/api/client.ts";
import { credName, provider } from "../../lib/credentials.ts";
import { nameOfId } from "../../lib/clientKeys.ts";
import { saveBlob } from "../../lib/download.ts";
import { t } from "../../lib/i18n.ts";
import { notify } from "../../lib/notify.ts";
import { SHOWN_BYTES } from "../../lib/usage.ts";
import { roles } from "../../themes/site/roles.ts";
import type { LogLine } from "./lines.ts";
import type { LiveRequest } from "./live.ts";
import { LogBlock, LogText } from "./LogText.tsx";
import { useRequestLog } from "./queries.ts";
import { clock, count, Level, resultOf, seconds } from "./words.tsx";

function Record({ id }: { id: string }) {
  const log = useRequestLog(id);
  // Not a failed read: there is nothing to retry. An ID no record has is `not_found`, an error.
  if (log.error instanceof ApiError && log.error.code === "records_not_kept")
    return (
      <EmptyState
        icon={<Icon icon={icons.logs} size="lg" />}
        title={t("logs.request.notKept")}
        headingLevel={roles.heading.section}
      />
    );
  return (
    <LogText
      title={t("logs.request.title")}
      what={t("logs.request.what")}
      read={log}
      text={log.data}
    />
  );
}

function Actions({ id }: { id: string }) {
  const log = useRequestLog(id);
  const { copy, isCopied } = useClipboard();
  const onCopy = async () => {
    if (!(await copy(id))) notify("error", t("logs.request.copyFailed"));
  };
  return (
    <>
      <Button
        label={t("logs.request.download")}
        icon={<Icon icon={icons.download} size="sm" />}
        isDisabled={log.data === undefined}
        onClick={() =>
          log.data !== undefined &&
          saveBlob(new Blob([log.data], { type: "text/plain" }), `request-${id}.log`)
        }
      />
      <Button
        label={t("logs.request.copyId")}
        icon={<Icon icon={isCopied ? "check" : "copy"} size="sm" />}
        onClick={() => void onCopy()}
      />
    </>
  );
}

const about = (id: string) => ({
  actions: id ? <Actions key={id} id={id} /> : undefined,
  record: id ? <Record key={id} id={id} /> : undefined,
});

/** What the client key of a request is called; null without one, or until the keys are read. */
function useClientName(id: string) {
  const keys = useClientKeys().data?.resources;
  if (!id || !keys) return null;
  return nameOfId(keys, id) ?? t("logs.request.deletedKey");
}

export function LiveDetails({ request, onClose }: { request: LiveRequest; onClose: () => void }) {
  const accounts = useCredentials().data?.credentials;
  const account = request.auth && accounts?.find((a) => a.auth_index === request.auth);
  const client = useClientName(request.clientKey);
  const [state, result] = resultOf(request);
  const latency = seconds(request.latency);
  const facts: [string, ReactNode][] = [];
  if (request.id) facts.push([t("logs.columns.request"), request.id]);
  if (account)
    facts.push([
      t("logs.request.account"),
      <Link
        key="account"
        href={accountsHref({ provider: provider(account), open: rowId(account) })}
      >
        {credName(account)}
      </Link>,
    ]);
  if (client) facts.push([t("logs.request.client"), client]);
  facts.push([
    t("logs.columns.latency"),
    request.ttft && !request.failed
      ? t("logs.request.firstToken", { latency, first: seconds(request.ttft) })
      : latency,
  ]);
  facts.push([
    t("logs.request.tokens"),
    t("logs.request.inOut", { input: count(request.input), output: count(request.output) }),
  ]);
  const { actions, record } = about(request.id);
  return (
    <Details
      title={request.model}
      state={
        <StateText state={state}>
          {t("logs.request.state", { result, time: clock(request.at) })}
        </StateText>
      }
      note={request.error?.isCut ? t("logs.request.cut", { size: SHOWN_BYTES / 1000 }) : undefined}
      facts={facts}
      actions={actions}
      record={
        (request.error || record) && (
          <VStack gap={roles.gap.card}>
            {request.error && (
              <LogBlock title={t("logs.request.failure")} code={request.error.text} />
            )}
            {record}
          </VStack>
        )
      }
      onClose={onClose}
    />
  );
}

/** A request by its ID, with the line that speaks for it when the log still holds one. */
export function LineDetails({
  id,
  line,
  onClose,
}: {
  id: string;
  line: LogLine | undefined;
  onClose: () => void;
}) {
  return (
    <Details
      title={id ? t("logs.request.name", { id }) : t("logs.request.line")}
      state={line && <Level level={line.parsed?.level} time={line.parsed?.time} />}
      note={line && (line.parsed?.message ?? line.text)}
      {...about(id)}
      onClose={onClose}
    />
  );
}
