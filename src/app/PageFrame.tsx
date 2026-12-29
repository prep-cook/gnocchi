// The one frame every page renders in: Astryx Layout with the padding set once on it, so the header
// and the content share one line and the title sits at the same place on every page. The header is
// one title row, as tall as a button, with the page's controls at its end; then the page's tabs and
// a long list's filter row. It stays while the body scrolls, and has no divider. The body is a
// column of sections spaced by the section gap, ending with the bottom padding.
// A detail panel stands beside the whole page, header included, behind a resize handle on desktop,
// so its title is level with the page's; on phones it is a bottom sheet. A panel with no `onClose`
// is a permanent rail: its sections bring their own padding, so the panel adds none.

import { lazy, Suspense, useEffect, useRef, type ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import type { LucideIcon } from "lucide-react";
import { Button } from "@astryxdesign/core/Button";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import {
  HStack,
  Layout,
  LayoutContent,
  LayoutHeader,
  LayoutPanel,
  StackItem,
  VStack,
} from "@astryxdesign/core/Layout";
import { ResizeHandle, useResizable } from "@astryxdesign/core/Resizable";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Heading } from "@astryxdesign/core/Text";
import { ActionMenu } from "../components/ActionMenu.tsx";
import { useHasPanelRoom } from "../components/useHasPanelRoom.ts";
import { useIsPresent } from "../components/useIsPresent.ts";
import { t } from "../lib/i18n.ts";
import { layout } from "../themes/site/layout.ts";
import { roles } from "../themes/site/roles.ts";
import { ShortLabelContext } from "./shortLabel.ts";
import { fits, useTitleFit } from "./useTitleFit.ts";

const styles = stylex.create({
  // With the header's 12 px this puts the body 16 px under the header's last row. The part inside
  // the scrolling content leaves room for the focus ring of what comes first there.
  content: {
    paddingBlockStart: "var(--spacing-1)",
  },
  // The scrollbar's place is kept, so that one that comes or goes does not change the width the
  // tables go by.
  gutter: {
    scrollbarGutter: "stable",
  },
  // The same place in the header, which does not scroll: its last control ends where the body does.
  headerGutter: {
    overflow: "hidden",
    scrollbarGutter: "stable",
  },
  // The page beside its panel: the frame inside scrolls, so it takes exactly the height there is.
  page: {
    height: "100%",
  },
});

// Only a phone shows the detail panel as a sheet, so the desktop never loads it.
const loadSheet = () =>
  import("@astryxdesign/core/BottomSheet").then((m) => ({ default: m.BottomSheet }));
const BottomSheet = lazy(loadSheet);

/**
 * The open detail of a row; omitting it closes the panel. Without `onClose` it is a
 * permanent rail the page always shows beside its content.
 */
type DetailPanel = { label: string; content: ReactNode; onClose?: () => void };

/** A field Esc belongs to: closing the panel from it would drop what was typed. */
const isEditable = (el: Element) =>
  el.matches("input:not([type=checkbox]):not([type=radio]), textarea, [contenteditable=true]");

/**
 * Esc from inside a closable panel closes it, as the phone's sheet does, unless focus is in a
 * field; focus then goes back to what had it before it entered the panel (the row that opened it),
 * when the page has not already put it somewhere.
 */
function useEscapeCloses(onClose: (() => void) | undefined) {
  const ref = useRef<HTMLDivElement>(null);
  // Pages pass a fresh closure each render; the listeners read the latest and stay subscribed, so
  // the opener they track survives re-renders.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  const closable = !!onClose;
  useEffect(() => {
    if (!closable) return;
    let outside: HTMLElement | null = null;
    const onFocus = (event: FocusEvent) => {
      const target = event.target as HTMLElement;
      if (!ref.current?.contains(target)) outside = target;
    };
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.key !== "Escape" || event.defaultPrevented || !ref.current?.contains(target))
        return;
      if (isEditable(target)) return;
      close.current?.();
      const opener = outside;
      requestAnimationFrame(() => {
        const active = document.activeElement;
        if ((!active || active === document.body) && opener?.isConnected) opener.focus();
      });
    };
    document.addEventListener("focusin", onFocus);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("keydown", onKey);
    };
  }, [closable]);
  return ref;
}

function EndPanel({ panel }: { panel: DetailPanel }) {
  const width = useResizable(layout.detailPanel);
  const ref = useEscapeCloses(panel.onClose);
  return (
    <>
      <ResizeHandle
        resizable={width.props}
        isReversed
        isAlwaysVisible={false}
        label={t("app.panel.resize", { panel: panel.label })}
      />
      <LayoutPanel
        ref={ref}
        resizable={width.props}
        hasDivider
        padding={panel.onClose ? roles.page.padding : 0}
        label={panel.label}
      >
        {panel.content}
      </LayoutPanel>
    </>
  );
}

/** A control beside the primary action: a button, or where the row is short a row of the menu. */
type HeaderAction = {
  label: string;
  icon?: LucideIcon;
  href?: string;
  onClick?: () => void;
  isDisabled?: boolean;
  /** It runs: its button turns, or the menu's. */
  isBusy?: boolean;
};

type FrameProps = {
  title: string;
  /** Before the title: the way back and the mark of what the page is about. */
  start?: ReactNode;
  /** The page's primary action, or its one control that is no plain button. */
  actions?: ReactNode;
  /** The other controls, before the primary action. */
  secondary?: readonly HeaderAction[];
  panel?: DetailPanel;
  /** The page's tabs and a long list's filter row; it stays in view while the body scrolls. */
  toolbar?: ReactNode;
  children: ReactNode;
};

type HeaderProps = Pick<FrameProps, "title" | "start" | "actions" | "secondary" | "toolbar"> & {
  isPhone: boolean;
};

/**
 * The title row, then the tabs and the filter row. The row is always one line: controls that do
 * not fit beside the title go into the menu, never under it.
 */
function FrameHeader({ title, start, actions, secondary = [], toolbar, isPhone }: HeaderProps) {
  const row = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const controls = useRef<HTMLElement>(null);
  const held = [title, ...secondary.map((action) => action.label), !!actions];
  const fit = useTitleFit({ row, heading, controls }, isPhone, held.join("|"));
  return (
    <LayoutHeader paddingBlockEnd={3} xstyle={!isPhone && styles.headerGutter}>
      {/* The name by which "/" finds the page's search field (searchKey.ts). */}
      <VStack gap={roles.gap.card} data-page-head="">
        <HStack ref={row} gap={2} vAlign="center" wrap="nowrap" height={layout.headerControl}>
          {start}
          <StackItem size="fill">
            <Heading
              ref={heading}
              level={roles.heading.page}
              accessibilityLevel={1}
              // Cut, with its tooltip, only where the shortest controls leave too little room.
              maxLines={1}
            >
              {title}
            </Heading>
          </StackItem>
          {(actions || secondary.length > 0) && (
            <StackItem size="static">
              <HStack ref={controls} gap={2} vAlign="center" wrap="nowrap">
                <Secondary actions={secondary} isMenu={fit !== fits.buttons} />
                <ShortLabelContext value={fit === fits.short}>{actions}</ShortLabelContext>
              </HStack>
            </StackItem>
          )}
        </HStack>
        {toolbar}
      </VStack>
    </LayoutHeader>
  );
}

/** The secondary controls, before the primary one: buttons, or the rows of one menu. */
function Secondary({ actions, isMenu }: { actions: readonly HeaderAction[]; isMenu: boolean }) {
  if (!actions.length) return null;
  if (isMenu) {
    const running = actions.find((action) => action.isBusy);
    return (
      <ActionMenu
        label={t("app.list.moreActions")}
        icon={running && <Spinner size="sm" aria-label={running.label} />}
        items={actions.map(({ label, icon, href, onClick, isDisabled }) => ({
          label,
          icon,
          href,
          onClick,
          isDisabled,
        }))}
      />
    );
  }
  return actions.map(({ icon, isBusy, ...action }, at) => (
    <Button
      // By place: a label that changes keeps its button, and the focus on it.
      key={at}
      variant="secondary"
      icon={icon && <Icon icon={icon} />}
      isLoading={isBusy}
      {...action}
    />
  ));
}

export function PageFrame(props: FrameProps) {
  const { panel, children } = props;
  const hasPanelRoom = useHasPanelRoom();
  const isPhone = useMediaQuery(layout.phone);
  const hasSheet = useIsPresent(!!panel) && !hasPanelRoom;
  // Before it is asked for, so that the first row opens without a wait.
  useEffect(() => {
    if (!hasPanelRoom) void loadSheet();
  }, [hasPanelRoom]);
  return (
    <>
      <Layout
        height="fill"
        end={panel && hasPanelRoom ? <EndPanel panel={panel} /> : undefined}
        content={
          <StackItem size="fill" xstyle={styles.page}>
            <Layout
              height="fill"
              padding={isPhone ? roles.page.phonePadding : roles.page.padding}
              header={<FrameHeader {...props} isPhone={isPhone} />}
              content={
                <LayoutContent xstyle={[styles.content, !isPhone && styles.gutter]}>
                  <VStack gap={roles.gap.section} paddingBlockEnd={roles.page.bottomPadding}>
                    {children}
                  </VStack>
                </LayoutContent>
              }
            />
          </StackItem>
        }
      />
      {hasSheet && (
        <Suspense fallback={null}>
          <BottomSheet
            isOpen={!!panel}
            onOpenChange={(open) => !open && panel?.onClose?.()}
            label={panel?.label ?? ""}
            height={roles.detailSheet.height}
          >
            {panel?.content}
          </BottomSheet>
        </Suspense>
      )}
    </>
  );
}
