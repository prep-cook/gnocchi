// The answer to "can it serve now", then what the page warns of beside the accounts.
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Heading, Text } from "@astryxdesign/core/Text";
import { LineSkeleton } from "../../components/LineSkeleton.tsx";
import { t } from "../../lib/i18n.ts";
import { roles } from "../../themes/site/roles.ts";
import type { Notice } from "./summary.ts";

type Count = { ready: number; total: number };
/** `ready` is null while nothing says what the keys do. */
type KeyCount = { ready: number | null; total: number };
type Waits = { act: number; wait: number; off: number };

function statusOf(accounts: Count, keys: KeyCount, act: number) {
  if (!accounts.ready && !keys.ready) return keys.ready === null ? "warning" : "error";
  return act || (accounts.total && !accounts.ready) ? "warning" : "success";
}

function headline(accounts: Count, { ready, total }: KeyCount) {
  if (accounts.total || !total)
    return accounts.ready ? t("overview.now.ready", accounts) : t("overview.now.none");
  return ready === null
    ? t("overview.now.keysUnknown", { total })
    : t("overview.now.keys", { ready, total });
}

/**
 * One sentence, and under it what the accounts that cannot serve wait for. Without accounts the
 * provider keys give the answer.
 */
export function Verdict({
  accounts,
  keys,
  counts,
}: {
  accounts: Count;
  keys: KeyCount;
  /** How many accounts need the operator, come back by themselves, and are switched off. */
  counts: Waits;
}) {
  const status = statusOf(accounts, keys, counts.act);
  return (
    <VStack gap={1}>
      <HStack gap={2} vAlign="center" wrap="nowrap">
        <Icon icon={status} color={status} size="md" />
        <Heading level={roles.heading.section}>{headline(accounts, keys)}</Heading>
      </HStack>
      {counts.act + counts.wait + counts.off > 0 && (
        <Text type={roles.textType.body} color="secondary" hasTabularNumbers>
          {t("overview.now.away", counts)}
        </Text>
      )}
    </VStack>
  );
}

export function LoadingVerdict() {
  return (
    <VStack gap={1}>
      <LineSkeleton role="heading" index={0} />
      <LineSkeleton role="body" index={1} />
    </VStack>
  );
}

function NoticeBanner({ notice }: { notice: Notice }) {
  return notice.kind === "noKeys" ? (
    <Banner
      status="warning"
      title={t("overview.notice.noKeys")}
      description={t("overview.notice.noKeysText")}
      endContent={<Button label={t("overview.start.key")} size="sm" href="#clients" />}
    />
  ) : (
    <Banner
      status="error"
      title={t("overview.notice.keysFailing")}
      description={t("overview.notice.keysFailingText", { count: notice.count })}
      // No status filter: a group with one failing key and working ones has a status of its own.
      endContent={<Button label={t("triage.row.why")} size="sm" href="#accounts?view=providers" />}
    />
  );
}

export function Notices({ notices }: { notices: Notice[] }) {
  return notices.map((notice) => <NoticeBanner key={notice.kind} notice={notice} />);
}
