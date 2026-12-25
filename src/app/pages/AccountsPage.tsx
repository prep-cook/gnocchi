// Accounts: every account and API key group on one page, a collapsible card per provider, after the
// Astryx `table-collapsible` template.
import { useCallback, useRef, useState, type Ref } from "react";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { VStack } from "@astryxdesign/core/Layout";
import { icons } from "../../components/icons.ts";
import { NoMatch } from "../../components/Narrowed.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import { Filters, ListMenu, SelectionBar } from "../../features/accounts";
import { GroupDialogs } from "../../features/providers";
import { t } from "../../lib/i18n.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { AddButton } from "../AddButton.tsx";
import { useConnectAccount } from "../connectEntry.ts";
import { PageFrame } from "../PageFrame.tsx";
import type { Shape } from "./accounts/cells.tsx";
import { LoadingCards } from "./accounts/LoadingCards.tsx";
import { panelOf } from "./accounts/panelOf.tsx";
import { ProviderSection } from "./accounts/ProviderSection.tsx";
import { useAccountsPage, type AccountsState } from "./accounts/useAccountsPage.ts";

/** The width of the cards, which says whether their tables have room for every column. */
function useWidth() {
  const [width, setWidth] = useState(0);
  const ref = useCallback((node: HTMLElement | null) => {
    if (!node) return;
    setWidth(node.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => entry && setWidth(entry.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** A phone selects several after its menu says so, until it is done. */
function usePicking(page: AccountsState, isNarrow: boolean) {
  const [isSelecting, setSelecting] = useState(false);
  const { selected, setSelected } = page.selection;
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
  page,
  shape,
  picking,
  addRef,
}: ViewProps & { picking: Picking; addRef: Ref<HTMLButtonElement> }) {
  const connect = useConnectAccount();
  const select = {
    label: t("accounts.list.selectMany"),
    icon: icons.ready,
    onClick: picking.start,
  };
  return (
    <>
      <ListMenu
        rows={page.rows}
        quota={page.quota}
        writes={page.writes}
        extra={[foldAll(page), ...(shape.isNarrow && !shape.isPicking ? [select] : [])]}
      />
      {shape.isPicking ? (
        <Button label={t("accounts.list.done")} onClick={picking.done} />
      ) : (
        <AddButton ref={addRef} label={t("accounts.page.add")} onClick={() => connect()} />
      )}
    </>
  );
}

type ViewProps = { page: AccountsState; shape: Shape };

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
  return (
    <NoMatch
      title={t("accounts.empty.noMatch")}
      onClear={() => page.setView({ q: "", state: "" })}
    />
  );
}

function Cards({ page, shape }: ViewProps) {
  if (page.isLoading) return <LoadingCards page={page} shape={shape} />;
  if (!page.listed.length) return <Nothing page={page} />;
  return page.listed.map(({ card, items, drawn }) => (
    <ProviderSection
      key={card.id}
      card={card}
      items={items}
      drawn={drawn}
      page={page}
      shape={shape}
      isOpen={!page.folded.has(card.id)}
      onOpenChange={(isOpen) =>
        page.setFolded((now) => {
          const next = new Set(now);
          if (isOpen) next.delete(card.id);
          else next.add(card.id);
          return next;
        })
      }
    />
  ));
}

export default function AccountsPage() {
  const addRef = useRef<HTMLButtonElement>(null);
  const page = useAccountsPage(() => addRef.current?.focus());
  const isNarrow = useMediaQuery(layout.phone);
  const [cardsRef, width] = useWidth();
  const picking = usePicking(page, isNarrow);
  const shape: Shape = {
    isNarrow,
    isTight: !isNarrow && width > 0 && width < layout.cardTightBelow,
    hasCount: width >= layout.cardCountFrom,
    isPicking: picking.isPicking,
  };
  const { selection, groups } = page;
  return (
    <PageFrame
      title={t("app.nav.accounts")}
      actions={<Actions page={page} shape={shape} picking={picking} addRef={addRef} />}
      toolbar={
        (page.cards.length > 0 || page.isLoading) && (
          <Filters
            view={page.view}
            setView={page.setView}
            count={page.view.q || page.view.state ? page.shown.length : undefined}
            onClear={() => page.setView({ q: "", state: "" })}
          />
        )
      }
      panel={panelOf(page)}
    >
      <ReadErrors page={page} />
      <VStack gap={roles.gap.card} ref={cardsRef}>
        <Cards page={page} shape={shape} />
      </VStack>
      {selection.selected.size > 0 && (
        <SelectionBar
          rows={selection.asPicked}
          shown={page.shown}
          selected={selection.selected}
          setSelected={selection.setSelected}
          writes={page.writes}
          onDeleted={page.onDeleted}
          onClear={picking.stop}
        />
      )}
      {page.writes.dialog}
      <GroupDialogs isBusy={groups.isBusy} writes={groups.writes} />
    </PageFrame>
  );
}
