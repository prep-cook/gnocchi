// "Needs handling": what only a person can bring back, from the incident-console template. The
// accounts and the provider key groups are listed with why and one button each; what recovers by
// itself, runs low or was switched off by the operator is not here. The details stand beside the
// list, on the first row until another is chosen; on a phone a row opens them as a sheet. Each group
// has a card of its own, as two lists share the page; a phone has no width to spare for one.
import { useRef, type ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Icon, type IconProps } from "@astryxdesign/core/Icon";
import { VStack } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { Heading } from "@astryxdesign/core/Text";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { useConnectAccount } from "../../app/connectEntry.ts";
import { PageFrame } from "../../app/PageFrame.tsx";
import { useHashParams } from "../../app/useHashRoute.ts";
import { icons } from "../../components/icons.ts";
import { Bone, LineSkeleton } from "../../components/LineSkeleton.tsx";
import { providerIcon } from "../../components/ProviderIcon.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import { Titled } from "../../components/Titled.tsx";
import { useHasPanelRoom } from "../../components/useHasPanelRoom.ts";
import { VerifyButton } from "../../components/VerifyButton.tsx";
import { verifyLink } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { useAttention } from "../../app/useAttention.ts";
import { DetailsShape, ItemDetails } from "./ItemDetails.tsx";
import { fixOf, type Item } from "../../lib/attention.ts";
import { useAccountFix } from "./useAccountFix.tsx";
import { markOf, nameOf, reasonOf } from "./words.ts";

// On a phone the rows, their dividers with them, reach both edges of the screen, as a table's do;
// their inset is the page's own padding, so their icons and buttons stand on the page's line.
const styles = stylex.create({
  bleed: { marginInline: "calc(-1 * var(--spacing-4))" },
  row: { paddingInline: "var(--spacing-4)" },
});

const useRowStyle = () => (useMediaQuery(layout.phone) ? styles.row : undefined);

function Group({ children }: { children: ReactNode }) {
  if (useMediaQuery(layout.phone))
    return (
      <List density="balanced" hasDividers xstyle={styles.bleed}>
        {children}
      </List>
    );
  return (
    <Card padding={0} width="100%">
      <List density="spacious" hasDividers>
        {children}
      </List>
    </Card>
  );
}

const SectionTitle = ({ icon, title }: { icon: IconProps["icon"]; title: string }) => (
  <Titled icon={icon}>
    <Heading level={roles.heading.card} accessibilityLevel={roles.heading.section}>
      {title}
    </Heading>
  </Titled>
);

type RowsProps = { openId?: string; onOpen: (id: string) => void };

/**
 * Signing in again and verifying the account need no look at the reason first; every other row opens
 * it.
 */
function RowButton({ item, onOpen }: { item: Item } & Pick<RowsProps, "onOpen">) {
  const connect = useConnectAccount();
  if (item.kind === "account" && fixOf(item) === "verify")
    return <VerifyButton link={verifyLink(item.account)} isInRow />;
  if (item.kind === "account" && fixOf(item) === "signIn")
    return (
      <Button
        label={t("attention.fix.signIn")}
        icon={<Icon icon={icons.signIn} size="sm" />}
        size="sm"
        onClick={() => connect(markOf(item))}
      />
    );
  return (
    <Button
      label={t("attention.list.why")}
      icon={<Icon icon={icons.info} size="sm" />}
      variant="ghost"
      size="sm"
      onClick={() => onOpen(item.id)}
    />
  );
}

function Rows({
  icon,
  title,
  items,
  openId,
  onOpen,
}: { icon: IconProps["icon"]; title: string; items: Item[] } & RowsProps) {
  const rowStyle = useRowStyle();
  if (!items.length) return null;
  return (
    <VStack gap={roles.gap.heading}>
      <SectionTitle icon={icon} title={title} />
      <Group>
        {items.map((item) => (
          <ListItem
            key={item.id}
            label={nameOf(item)}
            description={reasonOf(item)}
            startContent={<Icon icon={providerIcon(markOf(item))} size="md" />}
            endContent={<RowButton item={item} onOpen={onOpen} />}
            isSelected={item.id === openId}
            onClick={() => onOpen(item.id)}
            xstyle={rowStyle}
          />
        ))}
      </Group>
    </VStack>
  );
}

const shapes = ["a", "b", "c", "d"];

/** Rows on their way, under the group that is nearly always there when anything is. */
function LoadingRows() {
  const rowStyle = useRowStyle();
  return (
    <VStack
      gap={roles.gap.heading}
      role="status"
      aria-busy
      aria-label={t("attention.page.loading")}
    >
      <SectionTitle icon={icons.accounts} title={t("attention.list.accounts")} />
      <Group>
        {shapes.map((id, i) => (
          <ListItem
            key={id}
            label={<LineSkeleton role="body" index={i} />}
            description={<LineSkeleton role="supporting" index={i} />}
            startContent={<Bone width={layout.smallIcon} height={layout.smallIcon} radius={2} />}
            endContent={
              <Bone width={layout.valueSkeleton.width} height={layout.rowControl} radius={2} />
            }
            xstyle={rowStyle}
          />
        ))}
      </Group>
    </VStack>
  );
}

type Attention = ReturnType<typeof useAttention>;

function ReadErrors({ credentials, keys }: Pick<Attention, "credentials" | "keys">) {
  const reads = [
    { what: t("attention.read.accounts"), read: credentials },
    { what: t("attention.read.keys"), read: keys.config },
    { what: t("attention.read.traffic"), read: keys.usage },
  ];
  return reads
    .filter(({ read }) => read.isError)
    .map(({ what, read }) => (
      <ReadError key={what} error={read.error} what={what} retry={() => void read.refetch()} />
    ));
}

function Body({ attention, openId, onOpen }: { attention: Attention } & RowsProps) {
  const { credentials, keys, accounts, groups, isPending, isComplete } = attention;
  const isKnown = isComplete && !credentials.isError && !keys.config.isError;
  const isEmpty = !accounts.length && !groups.length;
  return (
    <>
      <ReadErrors credentials={credentials} keys={keys} />
      {/* With no row to show yet, a read that is still on its way may bring one. */}
      {isEmpty && (isPending || keys.usage.isPending) ? (
        <LoadingRows />
      ) : (
        <>
          <Rows
            icon={icons.accounts}
            title={t("attention.list.accounts")}
            items={accounts}
            openId={openId}
            onOpen={onOpen}
          />
          <Rows
            icon={icons.keys}
            title={t("attention.list.keys")}
            items={groups}
            openId={openId}
            onOpen={onOpen}
          />
          {isKnown && isEmpty && (
            <EmptyState
              icon={<Icon icon={icons.ready} size="lg" />}
              title={t("attention.empty.title")}
              headingLevel={roles.heading.section}
            />
          )}
        </>
      )}
    </>
  );
}

export default function Attention() {
  const attention = useAttention();
  const [params, setParams] = useHashParams();
  const hasPanelRoom = useHasPanelRoom();
  const list = useRef<HTMLElement>(null);
  // A row that is dealt with leaves the list with the button that had the focus.
  const fix = useAccountFix(() =>
    requestAnimationFrame(() => {
      if (document.activeElement === document.body)
        list.current?.querySelector<HTMLElement>("button")?.focus();
    }),
  );
  const items: Item[] = [...attention.accounts, ...attention.groups];
  const chosen = items.find((item) => item.id === params.item);
  const open = chosen ?? (hasPanelRoom ? items[0] : undefined);
  const close = () => setParams({ item: undefined }, "push");
  const details = attention.isPending
    ? hasPanelRoom && <DetailsShape />
    : open && (
        // Its own instance for each row, so a second press never reaches the row that follows.
        <ItemDetails
          key={open.id}
          item={open}
          fix={fix}
          onClose={hasPanelRoom ? undefined : close}
        />
      );
  // Without `onClose` the panel stays and brings no padding of its own; a sheet does both.
  const panel = details && {
    label: t("attention.panel.label"),
    content: hasPanelRoom ? <VStack padding={roles.page.padding}>{details}</VStack> : details,
    onClose: hasPanelRoom ? undefined : close,
  };
  return (
    <PageFrame title={t("attention.page.title")} panel={panel || undefined}>
      <VStack ref={list} gap={roles.gap.section}>
        <Body
          attention={attention}
          openId={open?.id}
          onOpen={(id) => setParams({ item: id }, "push")}
        />
      </VStack>
      {fix.dialog}
    </PageFrame>
  );
}
