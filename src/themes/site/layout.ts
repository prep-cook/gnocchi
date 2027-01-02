// Fixed sizes of the app frame, in the units the Astryx props take: numbers are pixels.
export const layout = {
  signInWidth: 400,
  // The logo above the sign-in card: the mark, and the name under it.
  logo: { mark: "var(--spacing-12)", name: "var(--spacing-8)" },
  // Settings that take a number or a duration: wide enough for "300 seconds", not the whole column.
  shortControlWidth: 200,
  // The three fields of a proxy in a settings row: a whole address, and the row's name beside it.
  proxyControlWidth: 280,
  // The phone breakpoint at which the page padding drops to 16 px: Astryx `md` (AppShell's phone
  // bar starts below it).
  phone: "(max-width: 47.99rem)",
  // From here the side nav, a list a phone's rows still fit in and the details stand side by side.
  panelRoom: "(min-width: 64rem)",
  // A device worked by touch, which has no use for the names of keys.
  touch: "(pointer: coarse)",
  // The detail panel beside a list, as the table-filter template sizes it: wide enough for a
  // MetadataList's label column, narrow enough to leave the table its columns.
  detailPanel: { defaultSize: 380, minSize: 320, maxSize: 480 },
  // The label column of the facts in a details panel, beside their values: the longest label,
  // on one line in every language.
  detailLabel: 104,
  // The small form dialog (FormDialog), wide enough for two fields side by side.
  formDialog: 480,
  // The wizard dialog (Wizard): connecting an account and setting up a tool.
  wizardDialog: 620,
  // The row inside a choice card (Wizard): as tall as the card's radio mark.
  choiceRow: "var(--spacing-6)",
  // The narrowest card a tool's name fits on one line.
  toolCardMin: 200,
  // Provider tiles: one in a row on a phone, two beside the rail.
  tileMin: 280,
  // A provider's requests as bars on small axes.
  spark: { height: 96 },
  // The mark before a list row, while the row is on its way.
  rowMark: "var(--spacing-5)",
  // Table columns, as px numbers: the Table takes no other unit for a fixed width.
  columns: {
    // One button, with the last cell's inset or on a phone's row the page's.
    menu: 72,
    // A payload rule's two places, and the same inset.
    ruleActions: 100,
    // A model's five places, and the same inset.
    modelActions: 184,
    // The least a model's name takes, and what it has at `modelsTightBelow`, where the other columns
    // start to grow: that width less the card's border and those columns.
    modelName: 190,
    modelNameWhole: 370,
    // A price as two ranges with what is said of it; then a provider and the price where the table is
    // tight: "Antigravity", and the ranges alone.
    price: 304,
    providerTight: 128,
    priceTight: 216,
    // A provider's card: the least a name takes, the type, the state with its button beside it, the
    // switch, and the row's five places, the last two with the cell's own inset.
    cardFluid: 140,
    // A bar with its percent: the least, beside the name's larger share of the free width.
    cardQuota: 128,
    // The icon and "Google AI Pro".
    type: 144,
    state: 280,
    switch: 56,
    cardActions: 168,
    // The percent, or the word that there is no quota, on a phone.
    percentNarrow: 60,
    // The same with the insets of a computer's rows.
    percentCompact: 76,
    // The checkbox column of a card, so a name starts where the card's title does.
    cardSelect: 48,
    // The type as its icon alone.
    typeIcon: 48,
    switchNarrow: 48,
    cardMenuNarrow: 44,
    count: 104,
    // "Requests" of a provider's card, which has no sort mark.
    cardCount: 92,
    // The least a column of one word takes beside wider ones.
    word: 72,
    // "Requests" without the sort mark.
    countNarrow: 88,
    // "Limit reached" after its icon, or "Add if missing".
    words: 136,
    // The least a provider's mark and name take, and a bar long enough to compare.
    source: 88,
    bar: 152,
    // What the cost table's name has at `costBarFrom`, where the bar starts to grow: that width less
    // the card's border and the other columns.
    costName: 280,
    percent: 40,
    // The attention mark, a gap and 100.0%.
    rate: 120,
    // "Failure rate" whole, beside its sort mark.
    failureRate: 128,
    // `rate` with the insets of a phone's rows.
    rateNarrow: 104,
    // A client key shown in full, on one line.
    wholeKey: 460,
    // A key's five places, with the last cell's inset.
    keyActions: 172,
    // A phone's menu, with the inset the last cell takes from the page's padding.
    menuNarrow: 56,
    // A day written out, in Chinese the longest.
    expiry: 144,
    // The use of a key's limit: the least for a bar, the words and the percent on one line, or the bar
    // over them.
    limit: 360,
    limitStacked: 200,
    // An amount on a phone, over the note on what it leaves out.
    costNarrow: 128,
    // "1.2M of 5M tokens", so every row's bar ends on one line.
    limitWords: 144,
    // "Output tokens", with the last column's inset.
    tokens: 136,
    requestId: 120,
    // A day and a time, in Chinese the longest.
    date: 192,
  },
  // The widths of the cards below which their tables give way, each above the sum of the columns it
  // then has, with room for the names and for the quota bar at its share (4 of 11): first the
  // requests and the word of the type, then the quota bar and the state's column, which goes under
  // the name, then the table for a phone's rows.
  cardTightBelow: 1142,
  cardCompactBelow: 966,
  cardNarrowBelow: 540,
  // What a wide card's height adds up to, as px numbers: folded, or its heading and header, its rows
  // and the button under them. They stand for a card that the browser has not laid out yet, so an
  // error only moves the scrollbar.
  cardHeights: { folded: 56, open: 116, row: 53, button: 40 },
  // The widths below which a table draws a phone's rows: its columns and its actions no longer fit.
  modelsNarrowBelow: 720,
  // Below this the provider and the price take the least, so that a model's name stays whole.
  modelsTightBelow: 900,
  // From here three fifths of the free room are more than `modelNameWhole`.
  modelsSharedFrom: 1108,
  // Above the width at which the action's quarter of the free room holds its longest words.
  rulesNarrowBelow: 620,
  keysNarrowBelow: 700,
  // Below the first the key table has no room for a whole key beside a limit on one line and an expiry
  // column, and below the second none beside a stacked limit either: each is the sum of the columns
  // and the card's border.
  keysStackedBelow: 1330,
  keysTightBelow: 1026,
  // What a key shown in full has of a phone's line, beside a name of any length.
  shownKeyMin: "50%",
  // The narrowest field of a key's limits before two stack.
  limitFieldMin: 140,
  // The width of the logs below which every tab draws a phone's rows.
  logNarrowBelow: 720,
  // The width below which the cost table's rows are a phone's: a name with its note no longer fits
  // beside four figures and the bar.
  costNarrowBelow: 800,
  // From the first the cost table's name keeps `costName` and its bar takes the further room; from the
  // second two fifths of the free room are more than that, and name and bar share it.
  costBarFrom: 866,
  costSharedFrom: 1134,
  // A computer's table row: a small button, its padding and the divider, also where it has text alone.
  tableRow: "calc(var(--size-element-sm) + 2 * var(--spacing-3) + var(--border-width))",
  // The tile a provider's mark sits on in its card's heading.
  providerTile: "var(--spacing-6)",
  // A card heading's inset and mark tile, so a phone row's name starts under the card's.
  cardLeadNarrow: 24,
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
  // The bars of a table on its way (DataTable): the first column's alternate, the line a phone
  // folds under it, and the other columns'.
  tableSkeleton: { first: ["60%", "45%"], second: "35%", other: "70%" },
  // A switch on its way.
  switchSkeleton: { width: "var(--spacing-10)", height: "var(--spacing-6)" },
  // A provider card's heading on its way: its name and its count.
  cardSkeleton: { name: "var(--spacing-12)", count: "var(--spacing-12)" },
  // A request's log on its way.
  logSkeleton: "var(--spacing-12)",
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
