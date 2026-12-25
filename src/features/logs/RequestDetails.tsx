// What an open request or line shows in the end panel (a bottom sheet on phones): its facts, and
// the request's log with its download.
import { Button } from "@astryxdesign/core/Button";
import { CodeBlock } from "@astryxdesign/core/CodeBlock";
import { useClipboard } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { VStack } from "@astryxdesign/core/Layout";
import { useCredentials } from "../../app/serverQueries.ts";
import { Details } from "../../components/Details.tsx";
import { icons } from "../../components/icons.ts";
import { Bone } from "../../components/LineSkeleton.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import { StateText } from "../../components/Titled.tsx";
import { credName } from "../../lib/credentials.ts";
import { saveBlob } from "../../lib/download.ts";
import { t } from "../../lib/i18n.ts";
import { notify } from "../../lib/notify.ts";
import { layout } from "../../themes/site/layout.ts";
import type { LogLine } from "./lines.ts";
import type { LiveRequest } from "./live.ts";
import { useRequestLog } from "./queries.ts";
import { clock, count, Level, resultOf, seconds } from "./words.tsx";

function Record({ id }: { id: string }) {
  const log = useRequestLog(id);
  if (log.isError)
    return (
      <ReadError error={log.error} what={t("logs.request.what")} retry={() => void log.refetch()} />
    );
  if (log.data === undefined)
    return (
      <VStack
        gap={4}
        aria-busy
        aria-label={t("app.read.loading", { what: t("logs.request.what") })}
      >
        <Bone height={layout.logSkeleton} />
      </VStack>
    );
  return (
    <CodeBlock
      title={t("logs.request.title")}
      code={log.data}
      language="http"
      width="100%"
      size="sm"
      isWrapped
      hasLanguageLabel={false}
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

const about = (id: string) =>
  id ? { actions: <Actions key={id} id={id} />, record: <Record key={id} id={id} /> } : {};

export function LiveDetails({ request, onClose }: { request: LiveRequest; onClose: () => void }) {
  const accounts = useCredentials().data?.credentials;
  const account = request.auth && accounts?.find((a) => a.auth_index === request.auth);
  const [state, result] = resultOf(request);
  const latency = seconds(request.latency);
  const facts: [string, string][] = [];
  if (request.id) facts.push([t("logs.columns.request"), request.id]);
  if (account) facts.push([t("logs.request.account"), credName(account)]);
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
  return (
    <Details
      title={request.model}
      state={
        <StateText state={state}>
          {t("logs.request.state", { result, time: clock(request.at) })}
        </StateText>
      }
      facts={facts}
      {...about(request.id)}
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
