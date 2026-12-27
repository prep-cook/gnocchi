// One value for each role that repeats across pages. Spacing comes from the house style: its layout
// spacing constants, its page frame and its rules for heading levels, cards and buttons. Type and
// control sizes are the library's. The Astryx templates the pages are built from settle the rest.
// DESIGN.md "Roles" lists every role. Spacing inside one template's own composition (a toolbar's
// `size="sm"`) stays as that template writes it and is not a role.

export const roles = {
  // The house style: padding 6 on Layout (24 px; 4 on a phone), set once so the header and
  // the content share one line and the title sits at the same place on every page; the body ends with
  // paddingBlockEnd 10 (40 px). The content stays uncapped to use the room on wide screens.
  page: { padding: 6, phonePadding: 4, bottomPadding: 10 },
  // The house style: SECTION_GAP between a page's sections, CARD_GAP between cards and between
  // blocks inside one card, and from the title row to the tabs, the filter row and the body;
  // CARD_PADDING the one Card padding. `heading` stands between a heading and what it heads.
  gap: { section: 6, card: 4, heading: 3 },
  card: { padding: 5 },
  // Every table (DataTable): roomy in its card, and closer on a phone, where it has no frame.
  table: { density: "spacious", phoneDensity: "balanced" },
  // The house style's page rules: the page, a section outside cards, a card's title, a
  // sub-block. The page's title is drawn as level 2 and announced as level 1 (PageFrame). Never two
  // headings stacked.
  // A details panel's title is drawn as level 3 and announced as level 2.
  heading: { page: 2, section: 2, card: 3, details: 3, inCard: 4 },
  // The level sets a heading's scale, so no Heading takes `type`. Text types by use: content and
  // cells; the line under a title and hints; field labels; identifiers (model IDs, keys, paths);
  // text inside another text.
  textType: {
    body: "body",
    supporting: "supporting",
    label: "label",
    identifier: "code",
    nested: "inherit",
  },
  // Emphasis inside a list or above a group of settings; a heading's weight comes from its level.
  textWeight: { emphasis: "semibold" },
  // The house style's button rules: one primary per view, default size (32 px), at
  // the header's end; other header controls default size too.
  primaryAction: { variant: "primary", size: "md" },
  // Row actions are ghost sm (28 px), as the house style.
  rowAction: { variant: "ghost", size: "sm" },
  detailSheet: { height: "tall" },
} as const;
