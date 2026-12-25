// The one frame every page renders in (DESIGN.md "Pages"), after the house style's PageFrame: Astryx Layout with the padding set once on it, so the
// header and the content share one line and the h1 sits at the same place on every page; the
// header holds the h1, one supporting line, the page's controls at the end (on a phone the
// primary one stays beside the title and the others go into a menu after it; under the line when
// they do not fit beside the title), a long list's filter row and the route's tabs, which sit on
// the header's divider; the body is a column of sections spaced by the section gap, ending with
// the bottom padding, and stops at the content width.
// A detail panel sits at the end behind a resize handle on desktop and is a bottom sheet on phones,
// as the table-filter template docks its job details. A panel with no `onClose` is a permanent
// rail: its sections bring their own padding, so the panel adds none.
//
// A page hosted by a route (app/pages/) renders through the host: as a tab, its frame takes the
// route's title, tabs and controls; inside a dialog, the dialog's frame draws the title, pins the
// filter row under it and the footer at its foot, and scrolls the controls and body between.

import {
  lazy,
  Suspense,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import * as stylex from "@stylexjs/stylex";
import type { LucideIcon } from "lucide-react";
import { useAppShellMobile } from "@astryxdesign/core/AppShell";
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
import { MoreMenu } from "@astryxdesign/core/MoreMenu";
import { ResizeHandle, useResizable } from "@astryxdesign/core/Resizable";
import { Heading, Text } from "@astryxdesign/core/Text";
import { t } from "../lib/i18n.ts";
import { layout } from "../themes/site/layout.ts";
import { roles } from "../themes/site/roles.ts";
import { PageHostContext, type PageHost } from "./pageHost.ts";
import { ShortLabelContext } from "./shortLabel.ts";
import { twoLineWidth } from "./titleWidth.ts";

const styles = stylex.create({
  // The controls keep the gap they had beside the title; the line sits right under the title.
  titleRows: {
    columnGap: "var(--spacing-3)",
    rowGap: 0,
  },
  fullRow: {
    flexBasis: "100%",
  },
  // The title takes what the controls leave and wraps there, only at a space; its one-line width
  // would push them to a row of their own.
  titleBeside: {
    flexBasis: 0,
    wordBreak: "keep-all",
  },
  // Under the line, at the end, a card gap (`roles.gap.card`) below it. A flex container, so the
  // controls keep their own width for the measurement rather than taking the row's.
  controlsBelow: {
    order: 1,
    flexBasis: "100%",
    display: "flex",
    justifyContent: "flex-end",
    marginBlockStart: "var(--spacing-4)",
  },
  // LayoutContent starts 16 px under the header's line. A table that comes first has its own head
  // for that, and pulls itself up only as LayoutContent's direct child, which it is not here. Any
  // heading before the table keeps the padding, as a banner, a card or a phone's filters do.
  column: {
    marginBlockStart: {
      default: null,
      ":has(> :first-child table):not(:has(> :first-child :is(h2, h3)))":
        "calc(-1 * var(--spacing-4))",
    },
  },
});

// Only a phone shows the detail panel as a sheet, so the desktop never loads it.
const BottomSheet = lazy(() =>
  import("@astryxdesign/core/BottomSheet").then((m) => ({ default: m.BottomSheet })),
);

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
        padding={panel.onClose ? 4 : 0}
        label={panel.label}
      >
        {panel.content}
      </LayoutPanel>
    </>
  );
}

/** A header control beside the primary action: a button, or on a phone a row of the menu. */
type HeaderAction = { label: string; icon?: LucideIcon; href?: string; onClick?: () => void };

type FrameProps = {
  title: string;
  /** The one supporting line under the h1. */
  meta?: ReactNode;
  /** The page's primary action, or its one control that is no plain button. */
  actions?: ReactNode;
  /** The other controls, before the primary action. */
  secondary?: readonly HeaderAction[];
  /** DESIGN.md "Roles", content width: a reading page caps its content, a list or dashboard is full. */
  width?: "reading" | "full";
  panel?: DetailPanel;
  /** A long list's filter row or a wizard's stepper; it stays in view while the body scrolls. */
  toolbar?: ReactNode;
  /** The buttons that close the body (a wizard's Back and next); pinned at a dialog's foot. */
  footer?: ReactNode;
  children: ReactNode;
};

/** A hosted page inside a dialog: the dialog has the title, so only the controls and the body. */
function DialogBody({ meta, actions, children }: FrameProps) {
  return (
    <VStack gap={roles.gap.section}>
      {(meta || actions) && (
        <HStack gap={3} vAlign="center" wrap="wrap">
          <StackItem size="fill">{meta}</StackItem>
          {actions}
        </HStack>
      )}
      {children}
    </VStack>
  );
}

type TitleRefs = {
  row: RefObject<HTMLElement | null>;
  heading: RefObject<HTMLHeadingElement | null>;
  controls: RefObject<HTMLElement | null>;
};

/** Measures a part of the heading's text as on one line, however it is wrapped now. */
const widthIn = (heading: HTMLElement) => (from: number, to: number) => {
  const text = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT).nextNode();
  if (!text) return 0;
  const part = document.createRange();
  part.setStart(text, from);
  part.setEnd(text, to);
  return Array.from(part.getClientRects()).reduce((sum, rect) => sum + rect.width, 0);
};

/**
 * Whether the page's controls fit beside the h1's text in the title row. On a phone the primary
 * action shows its short label when they do not fit on one line, and the title may then take two.
 * Only the title and the controls are measured, never the line under the title, so data arriving
 * cannot move them.
 */
function useControlsFit(
  { row, heading, controls }: TitleRefs,
  hasControls: boolean,
  titleText: string,
  isPhone: boolean,
) {
  const [beside, setBeside] = useState(true);
  // The title the short label was chosen for: another one is measured with the full label first.
  const [shortFor, setShortFor] = useState<string>();
  const isShort = isPhone && shortFor === titleText;
  const fullWidth = useRef(0);
  useLayoutEffect(() => {
    const measure = () => {
      if (!row.current || !heading.current || !controls.current) return;
      const gap = parseFloat(getComputedStyle(row.current).columnGap) || 0;
      const taken = gap + controls.current.getBoundingClientRect().width;
      if (isPhone) {
        const text = heading.current.textContent ?? "";
        const widthOf = widthIn(heading.current);
        const room = row.current.clientWidth;
        if (!isShort) fullWidth.current = taken;
        const isTight = widthOf(0, text.length) + fullWidth.current > room;
        setShortFor(isTight ? titleText : undefined);
        setBeside(twoLineWidth(text, widthOf) + taken <= room);
        return;
      }
      const text = document.createRange();
      text.selectNodeContents(heading.current);
      const title = text.getBoundingClientRect();
      // A title squeezed onto two lines beside the controls is itself the sign they do not fit.
      // Its first line's box is the one-line height (a computed line-height may be "normal").
      const firstLine = text.getClientRects()[0];
      const oneLine = !firstLine || title.height < firstLine.height * 1.5;
      setBeside(oneLine && title.width + taken <= row.current.clientWidth);
    };
    measure();
    // Not once the label has changed: this `measure` would take the short label for the full one,
    // and the two would swap without end.
    let isOver = false;
    void document.fonts?.ready.then(() => {
      if (!isOver) measure();
    });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    for (const el of [row.current, heading.current, controls.current])
      if (el) observer?.observe(el);
    return () => {
      isOver = true;
      observer?.disconnect();
    };
  }, [row, heading, controls, hasControls, titleText, isPhone, isShort]);
  return { beside, isShort };
}

/** The line under the title, held while a page's meta waits for its data, so nothing moves. */
function SupportingLine({ meta }: { meta: ReactNode }) {
  return (
    meta || (
      <Text type={roles.textType.supporting} aria-hidden>
        {"\u00a0"}
      </Text>
    )
  );
}

/**
 * The h1 with the controls at the end of its row, and its line under that row. Controls that do
 * not fit beside the title take their own row under the line as one group, rather than splitting
 * the title from its line. One wrapping row holds all three and only the controls' placement
 * changes, so they stay mounted (an open menu or confirmation survives the switch).
 */
function TitleRows({
  heading,
  title,
  titleText,
  meta,
  controls,
  isPhone,
}: {
  heading: RefObject<HTMLHeadingElement | null>;
  /** The h1, holding `heading`. */
  title: ReactNode;
  titleText: string;
  meta: ReactNode;
  controls: ReactNode;
  isPhone: boolean;
}) {
  const row = useRef<HTMLElement>(null);
  const controlsRef = useRef<HTMLElement>(null);
  const { beside, isShort } = useControlsFit(
    { row, heading, controls: controlsRef },
    !!controls,
    titleText,
    isPhone,
  );
  return (
    <HStack ref={row} vAlign="start" wrap="wrap" xstyle={styles.titleRows}>
      <StackItem size="fill" xstyle={isPhone && beside ? styles.titleBeside : undefined}>
        {title}
      </StackItem>
      {controls && (
        <StackItem size="static" xstyle={beside ? undefined : styles.controlsBelow}>
          {/* Measured at its full width beside the title; on its own row it may wrap. */}
          <HStack
            ref={controlsRef}
            gap={3}
            vAlign="center"
            hAlign="end"
            wrap={beside ? "nowrap" : "wrap"}
          >
            <ShortLabelContext value={isShort}>{controls}</ShortLabelContext>
          </HStack>
        </StackItem>
      )}
      <VStack xstyle={styles.fullRow}>
        <SupportingLine meta={meta} />
      </VStack>
    </HStack>
  );
}

type ControlsProps = Pick<FrameProps, "actions"> & {
  secondary: readonly HeaderAction[];
  isPhone: boolean;
};

/** The secondary controls as buttons before the primary one, or on a phone as a menu after it. */
function Controls({ actions, secondary, isPhone }: ControlsProps) {
  if (!isPhone)
    return (
      <>
        {secondary.map(({ icon, ...action }) => (
          <Button
            key={action.label}
            variant="secondary"
            icon={icon && <Icon icon={icon} />}
            {...action}
          />
        ))}
        {actions}
      </>
    );
  return (
    <>
      {actions}
      {secondary.length > 0 && (
        <MoreMenu
          label={t("app.list.moreActions")}
          variant="secondary"
          alignment="end"
          items={[...secondary]}
        />
      )}
    </>
  );
}

type HeaderProps = Pick<FrameProps, "title" | "meta" | "actions" | "secondary" | "toolbar"> & {
  host: PageHost | null;
  isPhone: boolean;
};

/** The title rows, then the filter row and the route's tabs. */
function FrameHeader({
  title,
  meta,
  actions,
  secondary = [],
  toolbar,
  host,
  isPhone,
}: HeaderProps) {
  const tab = host?.kind === "tab" ? host : null;
  const heading = useRef<HTMLHeadingElement>(null);
  const titleText = tab?.title ?? title;
  const controls = (tab?.actions || actions || secondary.length > 0) && (
    <>
      {tab?.actions}
      <Controls actions={actions} secondary={secondary} isPhone={isPhone} />
    </>
  );
  return (
    <LayoutHeader paddingBlockEnd={tab?.tabs ? 0 : undefined}>
      <VStack gap={roles.gap.card}>
        <TitleRows
          heading={heading}
          title={
            <Heading ref={heading} level={roles.heading.page}>
              {titleText}
            </Heading>
          }
          titleText={titleText}
          meta={meta}
          controls={controls}
          isPhone={isPhone}
        />
        {toolbar}
        {tab?.tabs}
      </VStack>
    </LayoutHeader>
  );
}

export function PageFrame(props: FrameProps) {
  const { width = "reading", panel, footer, children } = props;
  const host = useContext(PageHostContext);
  const isMobile = useAppShellMobile().isMobile;
  const isPhone = useMediaQuery(layout.phone);
  if (host?.kind === "dialog")
    return host.frame({ header: props.toolbar, content: <DialogBody {...props} />, footer });
  return (
    <>
      <Layout
        height="fill"
        padding={isPhone ? roles.page.phonePadding : roles.page.padding}
        defaultHasDividers
        end={panel && !isMobile ? <EndPanel panel={panel} /> : undefined}
        header={<FrameHeader {...props} host={host} isPhone={isPhone} />}
        content={
          <LayoutContent>
            <VStack
              gap={roles.gap.section}
              paddingBlockEnd={roles.page.bottomPadding}
              maxWidth={width === "reading" ? roles.content.settingsWidth : undefined}
              xstyle={styles.column}
            >
              {children}
              {footer}
            </VStack>
          </LayoutContent>
        }
      />
      {isMobile && (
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
