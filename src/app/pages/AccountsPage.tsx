// Accounts: every account and API key group on one page, a collapsible card per provider, after the
// Astryx `table-collapsible` template.
import { useMemo, useRef, type Ref } from "react";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { VStack } from "@astryxdesign/core/Layout";
import { icons } from "../../components/icons.ts";
import { NoMatch } from "../../components/Narrowed.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import { useIsPainted } from "../../components/useIsPainted.ts";
import { useWidth } from "../../components/useWidth.ts";
import { Filters, paintedOf, useListActions, SelectionBar } from "../../features/accounts";
import { GroupDialogs } from "../../features/providers";
import { t } from "../../lib/i18n.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { AddButton } from "../AddButton.tsx";
import { useConnectAccount } from "../connectEntry.ts";
import { PageFrame } from "../PageFrame.tsx";
import { Clock, type Shape } from "./accounts/cells.tsx";
import { LoadingCards } from "./accounts/LoadingCards.tsx";
import { panelOf } from "./accounts/panelOf.tsx";
import { heightOf, ProviderSection } from "./accounts/ProviderSection.tsx";
import { useAccountsPage, useOpenInView, type AccountsState } from "./accounts/useAccountsPage.ts";
import { useCardsPage, type CardsPage } from "./accounts/useCardsPage.ts";

/** A phone selects several after its menu says so, until it is done. */
function usePicking(page: AccountsState, isNarrow: boolean) {
  const { isSelecting, setSelecting, selected, setSelected } = page.selection;
  return {
    isPicking: isNarrow && (isSelecting || selected.size > 0),
    start: () => setSelecting(true),
    stop: () => setSelecting(false),
    done: () => {
      setSelecting(false);
      setSelected(new Set());
    },
  };
}

type Picking = ReturnType<typeof usePicking>;

function foldAll(page: AccountsState) {
  const ids = page.listed.map((c) => c.card.id);
  const isFolded = ids.length > 0 && ids.every((id) => page.folded.has(id));
  return {
    label: isFolded ? t("accounts.list.expandAll") : t("accounts.list.collapseAll"),
    icon: isFolded ? icons.expandAll : icons.collapseAll,
    onClick: () =>
      page.setFolded(
        (now) => new Set(isFolded ? [...now].filter((id) => !ids.includes(id)) : [...now, ...ids]),
      ),
  };
}

function Actions({
  shape,
  picking,
  addRef,
}: {
  shape: Shape;
  picking: Picking;
  addRef: Ref<HTMLButtonElement>;
}) {
  const connect = useConnectAccount();
  if (shape.isPicking) return <Button label={t("accounts.list.done")} onClick={picking.done} />;
  return <AddButton ref={addRef} label={t("accounts.page.add")} onClick={() => connect()} />;
}

type ViewProps = { page: AccountsState; forCards: CardsPage; shape: Shape };

function ReadErrors({ page }: { page: AccountsState }) {
  const { config, usage } = page.groups.keys;
  const reads = [
    { read: page.credentials, what: t("accounts.page.what") },
    { read: config, what: t("providers.page.what") },
    { read: usage, what: t("providers.usage.what") },
  ];
  return reads.map(
    ({ read, what }) =>
      read.isError && (
        <ReadError key={what} error={read.error} what={what} retry={() => void read.refetch()} />
      ),
  );
}

/** Where there is no card to show: nothing added yet, or nothing that matches. */
function Nothing({ page }: { page: AccountsState }) {
  if (!page.cards.length)
    return (
      page.credentials.data &&
      page.groups.keys.entries && (
        <EmptyState
          icon={<Icon icon={icons.accounts} size="lg" />}
          title={t("accounts.empty.title")}
          description={t("accounts.empty.description")}
          headingLevel={roles.heading.section}
        />
      )
    );
  return <NoMatch title={t("accounts.empty.noMatch")} onClear={page.clearView} />;
}

/** The rows each card has drawn by now: first those in view and the open one, then the others. */
function usePainted({ listed, folded }: AccountsState) {
  if (useIsPainted()) return listed.map(({ drawn }) => drawn);
  const cards = listed.map((c) => ({ ...c, isOpen: !folded.has(c.card.id) }));
  return cards.map(({ drawn, isOpen }, i) => {
    const above = cards.slice(0, i).reduce((sum, c) => sum + heightOf(c), 0);
    const inView = Math.ceil((window.innerHeight - above) / layout.cardHeights.row);
    return paintedOf(drawn, isOpen ? inView : 0);
  });
}

const NONE: ReadonlySet<string> = new Set();

function ListedCards({ page, forCards, shape }: ViewProps) {
  const painted = usePainted(page);
  const { selected } = page.selection;
  return page.listed.map(({ card, items, drawn }, i) => (
    <ProviderSection
      key={card.id}
      card={card}
      items={items}
      drawn={drawn}
      painted={painted[i]}
      // A card without a selected row does not follow the selection.
      selected={items.some(({ id }) => selected.has(id)) ? selected : NONE}
      page={forCards}
      shape={shape}
      isOpen={!page.folded.has(card.id)}
    />
  ));
}

function Cards(props: ViewProps) {
  const { page, forCards, shape } = props;
  if (page.isLoading) return <LoadingCards page={forCards} shape={shape} />;
  if (!page.listed.length) return <Nothing page={page} />;
  return <ListedCards {...props} />;
}

export default function AccountsPage() {
  const addRef = useRef<HTMLButtonElement>(null);
  const page = useAccountsPage(() => addRef.current?.focus());
  const forCards = useCardsPage(page);
  const [cardsRef, width] = useWidth();
  const isBelow = (limit: number) => width > 0 && width < limit;
  const isPhone = useMediaQuery(layout.phone);
  const isNarrow = isPhone || isBelow(layout.cardNarrowBelow);
  const picking = usePicking(page, isNarrow);
  const { isPicking } = picking;
  const isTight = !isNarrow && isBelow(layout.cardTightBelow);
  const isCompact = !isNarrow && isBelow(layout.cardCompactBelow);
  const shape = useMemo(
    (): Shape => ({ isNarrow, isTight, isCompact, isPicking }),
    [isNarrow, isTight, isCompact, isPicking],
  );
  useOpenInView(isNarrow || page.isLoading ? "" : page.openId, isCompact);
  const { selection, groups } = page;
  const select = {
    label: t("accounts.list.selectMany"),
    icon: icons.ready,
    onClick: picking.start,
  };
  const list = useListActions({
    rows: page.rows,
    quota: page.quota,
    writes: page.writes,
    extra: [foldAll(page), ...(shape.isNarrow && !shape.isPicking ? [select] : [])],
  });
  return (
    <PageFrame
      title={t("app.nav.accounts")}
      secondary={list.actions}
      actions={<Actions shape={shape} picking={picking} addRef={addRef} />}
      toolbar={
        (page.cards.length > 0 || page.isLoading) && (
          <Filters
            view={page.view}
            setView={page.setView}
            providers={page.providers}
            count={page.count}
            onClear={page.clearView}
          />
        )
      }
      panel={panelOf(page, forCards)}
    >
      <ReadErrors page={page} />
      <VStack gap={roles.gap.card} ref={cardsRef}>
        <Clock value={page.now}>
          <Cards page={page} forCards={forCards} shape={shape} />
        </Clock>
      </VStack>
      {selection.selected.size > 0 && (
        <SelectionBar
          isNarrow={shape.isNarrow}
          rows={selection.asPicked}
          entries={groups.entries}
          pickedKeys={selection.pickedKeys}
          shown={page.shown}
          selected={selection.selected}
          setSelected={selection.setSelected}
          writes={page.writes}
          isBlocked={groups.isBusy}
          onDeleted={page.onDeleted}
          onClear={picking.stop}
        />
      )}
      {list.field}
      {page.dialog}
      <GroupDialogs isBusy={groups.isBusy} writes={groups.writes} />
    </PageFrame>
  );
}
