// What a person must do, over what comes back by itself: after the dashboard-alert-rail template.
import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { Link } from "@astryxdesign/core/Link";
import { List, ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { markOf, nameOf, reasonOf } from "../../../features/attention";
import { icons } from "../../../components/icons.ts";
import { Bone, LineSkeleton } from "../../../components/LineSkeleton.tsx";
import { providerIcon } from "../../../components/ProviderIcon.tsx";
import { accountsHref } from "../../../lib/accountRows.ts";
import { t } from "../../../lib/i18n.ts";
import { roughSpan } from "../../../lib/time.ts";
import { layout } from "../../../themes/site/layout.ts";
import { Section } from "./Section.tsx";
import type { Overview } from "./useOverview.ts";

/** A list reaches both edges of a phone, its rows inset by the page's own padding. */
const styles = stylex.create({
  bleed: { marginInline: "calc(-1 * var(--spacing-4))" },
  row: { paddingInline: "var(--spacing-4)" },
});

/** The most rows a list shows; the rest are on the page it links to. */
const MOST = 5;

type Line = { key: string; name: string; note: string; mark: string; href: string };

/** `lines` null: still on their way. `empty` stands where there is no line. */
function Lines({ lines, empty }: { lines: Line[] | null; empty: string }) {
  const isPhone = useMediaQuery(layout.phone);
  const rowStyle = isPhone ? styles.row : undefined;
  if (lines && !lines.length)
    return (
      <Text type="supporting" color="secondary">
        {empty}
      </Text>
    );
  return (
    <List density="balanced" hasDividers xstyle={isPhone ? styles.bleed : undefined}>
      {lines
        ? lines.map((line) => (
            <ListItem
              key={line.key}
              label={line.name}
              description={line.note}
              startContent={<Icon icon={providerIcon(line.mark)} size="md" />}
              href={line.href}
              xstyle={rowStyle}
            />
          ))
        : Array.from({ length: MOST }, (_, i) => (
            <ListItem
              key={i}
              label={<LineSkeleton role="body" index={i} />}
              description={<LineSkeleton role="supporting" index={i} />}
              startContent={<Bone width={layout.rowMark} height={layout.rowMark} radius={2} />}
              xstyle={rowStyle}
            />
          ))}
    </List>
  );
}

function needLines(needs: Overview["needs"]): Line[] {
  return needs.slice(0, MOST).map((item) => ({
    key: item.id,
    name: nameOf(item),
    note: reasonOf(item),
    mark: markOf(item),
    href: `#attention?item=${encodeURIComponent(item.id)}`,
  }));
}

function soonLines(soon: Overview["soon"], now: number): Line[] {
  return soon.slice(0, MOST).map(({ row, at }) => ({
    key: row.key,
    name: row.name,
    note: t("accounts.state.backIn", { time: roughSpan(at - now) }),
    mark: row.provider,
    href: accountsHref({ open: row.id }),
  }));
}

export function Rail({ data }: { data: Overview }): ReactNode {
  const { isLoading, needs, soon, now, hasKeyReport } = data;
  // With the key report unread the list may miss key groups: it gives no total and no "nothing".
  const all = !isLoading && hasKeyReport && needs.length > MOST && needs.length;
  return (
    <>
      <Section
        icon={icons.attention}
        title={t("overview.needs.title")}
        end={all && <Link href="#attention">{t("overview.needs.all", { n: all })}</Link>}
      >
        <Lines
          lines={isLoading ? null : needLines(needs)}
          empty={hasKeyReport ? t("overview.needs.none") : "—"}
        />
      </Section>
      <Section icon={icons.waiting} title={t("overview.soon.title")}>
        <Lines lines={isLoading ? null : soonLines(soon, now)} empty={t("overview.soon.none")} />
      </Section>
    </>
  );
}
