// Fixed sizes of the app frame, in the units the Astryx props take: numbers are pixels.
export const layout = {
  signInWidth: 400,
  // The logo above the sign-in card: the mark, and the name under it.
  logo: { mark: "var(--spacing-12)", name: "var(--spacing-8)" },
  // Settings that take a number or a duration: wide enough for "300 seconds", not the whole column.
  shortControlWidth: 200,
  // The phone breakpoint at which the page padding drops to 16 px: Astryx `md` (AppShell's phone
  // bar starts below it).
  phone: "(max-width: 47.99rem)",
  // The detail panel beside a list, as the table-filter template sizes it: wide enough for a
  // MetadataList's label column, narrow enough to leave the table its columns.
  detailPanel: { defaultSize: 380, minSize: 320, maxSize: 480 },
  // The small form dialog (FormDialog), wide enough for two fields side by side.
  formDialog: 480,
  // The wizard dialog (Wizard): connecting an account and setting up a tool.
  wizardDialog: 620,
  // The row inside a choice card (Wizard): as tall as the card's radio mark.
  choiceRow: "var(--spacing-6)",
  // The narrowest card a tool's name fits on one line.
  toolCardMin: 200,
  // Metric cards: two in a row on a phone, four on a desktop.
  metricCardMin: 160,
  // Table columns, as px numbers: the Table takes no other unit for a fixed width.
  columns: {
    // Page padding, checkbox and gap, so the checkbox starts on the page's line.
    selection: 56,
    // The row menu's button plus the inset the last column takes from the page's padding.
    menu: 72,
    count: 104,
    // "Requests" without the sort mark.
    countNarrow: 88,
    // A provider's mark and name, and a bar still long enough to compare.
    source: 112,
    bar: 64,
    percent: 40,
    // The attention mark, a gap and 100.0%.
    rate: 120,
    // Copy, set up and the menu, with the last column's inset.
    actions: 280,
    actionsNarrow: 200,
    requestId: 120,
    // A day and a time.
    date: 160,
  },
  // The side nav opens at 240 and can be dragged between 220 and 420.
  sidebar: { defaultWidth: 240, minWidth: 220, maxWidth: 420 },
  // The config editor dialog uses the settings dialog's size; its code box takes that height
  // less the title rows, footer and padding,
  // and scrolls inside.
  codeEditor: { height: "calc(min(50rem, 100dvh - 2rem) - 11rem)" },
  // Menus and selectors show this many pixels of rows before scrolling; the viewport still bounds
  // them. Astryx Selector's 300 px cap requires scrolling even for eight rows on a tall screen.
  menuMaxHeight: 640,
  // Icon size="sm" (Astryx 0.7.11): the empty slot that keeps a menu's counts in line with a check.
  smallIcon: 16,
  valueSkeleton: { width: "8rem", height: "1em" },
  // A line of text on its way (LineSkeleton): as tall as the text's own line, with a bar in it.
  lineSkeleton: { line: "1lh", bar: "60%" },
  // The bars of a table on its way (LoadingTable): the first column's alternate, the line a phone
  // folds under it, and the other columns'.
  tableSkeleton: { first: ["60%", "45%"], second: "35%", other: "70%" },
  // A switch on its way.
  switchSkeleton: { width: "var(--spacing-10)", height: "var(--spacing-6)" },
  // A provider's card on its way: its name, its count and its state.
  cardSkeleton: { name: "40%", count: "60%", state: "50%" },
  // A request's log on its way.
  logSkeleton: "var(--spacing-12)",
  // The row over the accounts: the search, the filter and the selection's bar, the tallest of them.
  toolbarRow: "var(--spacing-11)",
  // The settings template's two columns, a Region's heading and its controls, are each at least
  // this wide; where both do not fit they stack.
  settingsColumnMin: 320,
  // The title row is as tall as a button on every page, with or without one; a control in it that is
  // no button takes the same height.
  headerControl: "var(--size-element-md)",
  rowControl: "var(--size-element-sm)",
  // The settings-dialog template's frame: 1120 x min(800, viewport less 2rem), one size for every
  // panel so the frame does not jump as panels change; below 40rem the side rail becomes a tab
  // strip (the template's 640px).
  settingsDialog: {
    width: 1120,
    height: "min(50rem, calc(100dvh - 2rem))",
    narrowViewport: "(max-width: 40rem)",
    // SideNavHeading's own row height, so the hand-set title lines up with the nav labels.
    headingRow: 32,
  },
} as const;
