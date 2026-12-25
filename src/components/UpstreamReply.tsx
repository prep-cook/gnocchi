import { CodeBlock } from "@astryxdesign/core/CodeBlock";
import { t } from "../lib/i18n.ts";

/** Indented when it is JSON, else as it came. */
function pretty(message: string) {
  try {
    return { code: JSON.stringify(JSON.parse(message), null, 2), language: "json" };
  } catch {
    return { code: message, language: "text" };
  }
}

/** What the provider answered, in its own words. */
export function UpstreamReply({ message }: { message: string }) {
  return (
    <CodeBlock
      title={t("accounts.panel.upstream")}
      {...pretty(message)}
      width="100%"
      size="sm"
      isWrapped
      hasLanguageLabel={false}
    />
  );
}
