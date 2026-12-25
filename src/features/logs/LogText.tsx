// The text of one log in the details: a request's log or an error log, with the library's copy.
import type { UseQueryResult } from "@tanstack/react-query";
import { CodeBlock } from "@astryxdesign/core/CodeBlock";
import { VStack } from "@astryxdesign/core/Layout";
import { Bone } from "../../components/LineSkeleton.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import { t } from "../../lib/i18n.ts";
import { layout } from "../../themes/site/layout.ts";

export function LogText({
  title,
  what,
  read,
  text,
}: {
  title: string;
  /** What is read, as its error and its loading name it. */
  what: string;
  read: UseQueryResult;
  text: string | undefined;
}) {
  if (read.isError)
    return <ReadError error={read.error} what={what} retry={() => void read.refetch()} />;
  if (text === undefined)
    return (
      <VStack gap={4} aria-busy aria-label={t("app.read.loading", { what })}>
        <Bone height={layout.logSkeleton} />
      </VStack>
    );
  return <LogBlock title={title} code={text} />;
}

/** A log's or a failed answer's text, with the library's copy. */
export function LogBlock({ title, code }: { title: string; code: string }) {
  return (
    <CodeBlock
      title={title}
      code={code}
      language="http"
      width="100%"
      size="sm"
      isWrapped
      hasLanguageLabel={false}
    />
  );
}
