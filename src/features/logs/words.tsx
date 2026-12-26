// What the tables and the details say the same way.
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { Timestamp } from "@astryxdesign/core/Timestamp";
import { StateText, type State } from "../../components/Titled.tsx";
import type { ErrorLogFile } from "../../lib/api/logs.ts";
import { currentLocale, t } from "../../lib/i18n.ts";
import type { LiveRequest } from "./live.ts";

export const number = (value: string) => <Text hasTabularNumbers>{value}</Text>;
export const count = (n: number) => t("logs.unit.count", { n });
export const seconds = (ms: number) => t("logs.unit.seconds", { s: ms / 1000 });
export const clock = (at: number) =>
  new Intl.DateTimeFormat(currentLocale(), { timeStyle: "medium", hourCycle: "h23" }).format(at);

export const fileDate = (f: ErrorLogFile) =>
  f.modified > 0 && <Timestamp value={f.modified} format="date_time" />;
export const fileSize = (f: ErrorLogFile) => t("logs.errors.size", { size: f.size / 1024 });

export const resultOf = (r: LiveRequest): [State, string] => {
  if (!r.failed) return ["ready", t("logs.result.ok")];
  return [
    "attention",
    r.status ? t("logs.result.failedStatus", { status: r.status }) : t("logs.result.failed"),
  ];
};

/** A log level as a state; null for a line that has none. */
function levelOf(level: string | undefined): [State, string] | null {
  if (!level) return null;
  if (/^(error|fatal|panic)$/.test(level)) return ["attention", t("logs.level.error")];
  if (/^warn(ing)?$/.test(level)) return ["waiting", t("logs.level.warn")];
  return ["info", t("logs.level.info")];
}

export function Level({ level, time }: { level: string | undefined; time?: string }) {
  const found = levelOf(level);
  if (!found) return time ? <Text color="secondary">{time}</Text> : null;
  const [state, word] = found;
  return (
    <StateText state={state}>
      {time ? t("logs.line.levelTime", { level: word, time }) : word}
    </StateText>
  );
}

/** The link that opens a row's details; `arg` finds it again to take the focus back. */
export const OpenLink = ({ arg, href, label }: { arg: string; href: string; label: string }) => (
  <Link href={href} color="primary" maxLines={1} data-log={arg}>
    {label}
  </Link>
);
