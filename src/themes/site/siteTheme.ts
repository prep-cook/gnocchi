import { defineTheme, type TokenName, type TokenValue } from "@astryxdesign/core/theme";
import { neutralIconRegistry } from "@astryxdesign/theme-neutral";

type Pair = [light: string, dark: string];
type Tokens = Partial<Record<TokenName, TokenValue>>;

const ink = "#241E1C";
const night = "#1A1615";
const white = "#FFFFFF";

/**
 * The palette: every colour of the dashboard as a [light, dark] role (DESIGN.md "Colour"). This is
 * the only place a colour value is written; the tokens below name roles.
 */
export const colors = {
  ink: [ink, "#EAE7E6"],
  sub: ["#625855", "#B9B3B1"],
  control: ["#8F8785", "#76706E"],
  line: ["#E6E2E0", "#393433"],
  body: ["#F8F5F4", night],
  surface: [white, "#242120"],
  raised: [white, "#2E2A29"],
  // Full-strength ink: the washes over a surface, and the label on a control-grey fill.
  strong: [ink, white],
  // The darkest tone of each mode: the label on the accent, the scrim and the shadow.
  shade: [ink, night],
  onStatus: [white, night],
  accent: ["#EA6A50", "#F98B6F"],
  // The accent as text: the fill is too light to read on a light surface.
  accentText: ["#B84832", "#F98B6F"],
  error: ["#BA4B65", "#E07C8D"],
  warning: ["#935F01", "#EEBC4A"],
  success: ["#237C40", "#5DC47E"],
  chart: ["#DD8461", "#E8A182"],
  logo: ["#EB664C", "#FB896D"],
} satisfies Record<string, Pair>;

const alpha = ([light, dark]: Pair, onLight: string, onDark: string): Pair => [
  light + onLight,
  dark + onDark,
];
/** A hue as a quiet fill behind ink. */
const tint = (role: Pair) => alpha(role, "1F", "2E");
/** Ink at 4 % and 9 % (white at 5 % and 10 % in dark), the only greys that are not solid. */
const wash = alpha(colors.strong, "0A", "0D");
const washStrong = alpha(colors.strong, "17", "1A");

/** Surfaces, text, borders and the accent. */
const chromeTokens: Tokens = {
  "--color-background-body": colors.body,
  "--color-background-surface": colors.surface,
  "--color-background-card": colors.surface,
  "--color-background-popover": colors.raised,
  "--color-background-muted": wash,
  "--color-background-inverted": colors.ink,
  "--color-overlay": alpha(colors.shade, "80", "CC"),
  "--color-overlay-hover": wash,
  "--color-overlay-pressed": washStrong,
  "--color-neutral": washStrong,
  "--color-shadow": alpha(colors.shade, "1A", "4D"),
  "--color-tint-hover": colors.strong,

  "--color-border": colors.line,
  "--color-border-emphasized": colors.control,
  "--color-border-control": colors.control,
  "--color-track": colors.line,
  "--color-skeleton": colors.line,

  "--color-text-primary": colors.ink,
  "--color-text-secondary": colors.sub,
  "--color-text-disabled": colors.control,
  "--color-icon-primary": colors.ink,
  "--color-icon-secondary": colors.sub,
  "--color-icon-disabled": colors.control,
  "--color-on-dark": colors.surface[0],
  "--color-on-light": colors.ink[0],

  "--color-accent": colors.accent,
  "--color-accent-muted": tint(colors.accent),
  "--color-on-accent": colors.shade,
  "--color-text-accent": colors.accentText,
  "--color-icon-accent": colors.accentText,
  // The accent itself is 2.90:1 on the page, too faint for a focus ring.
  "--focus-outline-color": colors.accentText,
};

/**
 * One status as fill, text, icon and border. Text on its muted fill is ink: the hue on its own tint
 * falls to 3.8:1.
 */
const status = (name: "success" | "warning" | "error" | "info", role: Pair, muted: Pair) =>
  ({
    [`--color-${name}`]: role,
    [`--color-text-${name}`]: role,
    [`--color-icon-${name}`]: role,
    [`--color-border-${name}`]: role,
    [`--color-on-${name}`]: colors.onStatus,
    [`--color-${name}-muted`]: muted,
    [`--color-on-${name}-muted`]: colors.ink,
  }) as Tokens;

/** One of Astryx's named hues (Badge, Token, Card), drawn like a muted status. */
const hue = (name: string, role: Pair, muted: Pair) =>
  ({
    [`--color-background-${name}`]: muted,
    [`--color-border-${name}`]: role,
    [`--color-icon-${name}`]: role,
    [`--color-text-${name}`]: colors.ink,
  }) as Tokens;

/** The palette has no blue, so info and the cold hues are grey. */
const statusTokens: Tokens = {
  ...status("success", colors.success, tint(colors.success)),
  ...status("warning", colors.warning, tint(colors.warning)),
  ...status("error", colors.error, tint(colors.error)),
  ...status("info", colors.sub, washStrong),
  // Carries --color-on-dark text in both modes, so both take the darker red.
  "--color-background-error-inverted": colors.error[0],

  ...hue("red", colors.error, tint(colors.error)),
  ...hue("yellow", colors.warning, tint(colors.warning)),
  ...hue("green", colors.success, tint(colors.success)),
  ...hue("teal", colors.success, tint(colors.success)),
  ...hue("orange", colors.accentText, tint(colors.accent)),
  ...hue("pink", colors.accentText, tint(colors.accent)),
  ...hue("blue", colors.sub, washStrong),
  ...hue("cyan", colors.sub, washStrong),
  ...hue("purple", colors.sub, washStrong),
  "--color-background-gray": colors.control,
  "--color-border-gray": colors.line,
  "--color-icon-gray": colors.sub,
  "--color-text-gray": colors.strong,
};

/** Astryx's chart colours. Only blue has a use here (charts.ts). */
const dataTokens: Tokens = {
  "--color-data-neutral": colors.control,
  "--color-data-categorical-blue": colors.chart,
  "--color-data-categorical-orange": colors.logo,
  "--color-data-categorical-red": colors.error,
  "--color-data-categorical-pink": colors.accentText,
  "--color-data-categorical-brown": colors.warning,
  "--color-data-categorical-green": colors.success,
  "--color-data-categorical-teal": colors.success,
  "--color-data-categorical-cyan": colors.sub,
  "--color-data-categorical-indigo": colors.sub,
  "--color-data-categorical-purple": colors.sub,
};

/**
 * Code in the config editor and the diffs. The diff rows are fainter than a muted fill.
 */
const syntaxTokens: Tokens = {
  "--color-syntax-background": colors.surface,
  "--color-syntax-variable": colors.ink,
  "--color-syntax-attribute": colors.ink,
  "--color-syntax-comment": colors.sub,
  "--color-syntax-operator": colors.sub,
  "--color-syntax-punctuation": colors.sub,
  "--color-syntax-keyword": colors.accentText,
  "--color-syntax-function": colors.accentText,
  "--color-syntax-type": colors.accentText,
  "--color-syntax-tag": colors.accentText,
  "--color-syntax-property": colors.accentText,
  "--color-syntax-string": colors.success,
  "--color-syntax-number": colors.warning,
  "--color-syntax-constant": colors.warning,
  "--color-syntax-added": alpha(colors.success, "14", "1F"),
  "--color-syntax-removed": alpha(colors.error, "14", "1F"),
};

const ring = ([light, dark]: Pair) => `inset 0px 0px 0px 2px light-dark(${light}, ${dark})`;

/** The coloured rings inside a field's edge; the library's drop shadows stay. */
const ringTokens: Tokens = {
  "--shadow-inset-hover": ring(alpha(colors.accent, "4D", "4D")),
  "--shadow-inset-selected": ring(alpha(colors.accent, "80", "80")),
  "--shadow-inset-success": ring(alpha(colors.success, "4D", "4D")),
  "--shadow-inset-warning": ring(alpha(colors.warning, "4D", "4D")),
  "--shadow-inset-error": ring(alpha(colors.error, "4D", "4D")),
};

const sans = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

type ThemeConfig = Parameters<typeof defineTheme>[0];

/** Families only: with no `scale`, sizes and line heights stay the library's. */
const siteFonts: ThemeConfig["typography"] = {
  body: { family: "Figtree", fallbacks: sans },
  heading: { family: "Figtree", fallbacks: sans },
  // Liberation Mono and Courier New are Courier's metrics and look like it; the common Linux, Windows
  // and editor monos come first so a desktop without SF Mono or Consolas does not land on them.
  code: {
    family: "ui-monospace",
    fallbacks:
      '"SF Mono", Menlo, "Cascadia Code", Consolas, "JetBrains Mono", "Fira Code", "Noto Sans Mono", "DejaVu Sans Mono", "Liberation Mono", monospace',
  },
};

const siteAdaptations: ThemeConfig["adaptations"] = {
  rules: [
    // Reduced motion turns motion off, not down: Astryx alone still fades for up to 200 ms.
    {
      when: { motion: "reduce" },
      value: {
        tokens: {
          "--duration-fast-min": "0ms",
          "--duration-fast": "0ms",
          "--duration-fast-max": "0ms",
          "--duration-medium-min": "0ms",
          "--duration-medium": "0ms",
          "--duration-medium-max": "0ms",
          "--duration-slow-min": "0ms",
          "--duration-slow": "0ms",
          "--duration-slow-max": "0ms",
        },
      },
    },
  ],
};

/**
 * The site theme: Astryx's own look with this palette. Type sizes, control sizes, radii, component
 * styles and motion are the library's. It does not extend the neutral theme, whose component rules
 * bring greys of their own; only neutral's icons (lucide) are used. `astryx theme build` writes it
 * to site.*.
 */
export const siteTheme = defineTheme({
  name: "site",
  icons: neutralIconRegistry,
  typography: siteFonts,
  adaptations: siteAdaptations,
  tokens: {
    ...chromeTokens,
    ...statusTokens,
    ...dataTokens,
    ...syntaxTokens,
    ...ringTokens,
    // Weights are 400, 500 and 600.
    "--font-weight-bold": "600",
  },
});
