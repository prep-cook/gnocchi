import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { siteTheme as builtTheme } from "./site.js";
import { colors, siteTheme } from "./siteTheme.ts";

type Role = keyof typeof colors;

/** WCAG relative luminance of a #RRGGBB colour. */
function luminance(hex: string) {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const [dark = 0, light = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

const PAIRS: [text: Role, on: Role, least: number][] = [
  ["ink", "body", 4.5],
  ["ink", "surface", 4.5],
  ["ink", "raised", 4.5],
  ["sub", "body", 4.5],
  ["sub", "surface", 4.5],
  ["sub", "raised", 4.5],
  ["shade", "accent", 4.5],
  ["accentText", "surface", 4.5],
  ["error", "surface", 4.5],
  ["warning", "surface", 4.5],
  ["success", "surface", 4.5],
  ["strong", "control", 4.5],
  ["control", "surface", 3],
  ["accentText", "body", 3],
];

for (const [index, mode] of ["light", "dark"].entries())
  test(`the palette's contrast holds in ${mode} mode`, () => {
    for (const [text, on, least] of PAIRS) {
      const ratio = contrast(colors[text][index], colors[on][index]);
      assert.ok(ratio >= least, `${text} on ${on} is ${ratio.toFixed(2)}, not ${least}`);
    }
  });

test("every colour token takes a value of the palette", () => {
  const palette = new Set<string>(Object.values(colors).flat());
  const strays = Object.entries(siteTheme.tokens)
    .filter(([name]) => /^--(?:color|shadow-inset)-/.test(name))
    .filter(([, value]) =>
      (value.match(/#[\da-f]{3,8}\b/gi) ?? []).some((hex) => !palette.has(hex.slice(0, 7))),
    );
  assert.deepEqual(strays, []);
});

test("the approved tokens keep their values", () => {
  const { tokens } = siteTheme;
  assert.equal(tokens["--focus-outline-color"], `light-dark(${colors.accentText.join(", ")})`);
  assert.equal(tokens["--color-background-muted"], "light-dark(#241E1C0A, #FFFFFF0D)");
  assert.equal(tokens["--color-overlay-pressed"], "light-dark(#241E1C17, #FFFFFF1A)");
  assert.equal(tokens["--color-accent-muted"], "light-dark(#EA6A501F, #F98B6F2E)");
  assert.equal(tokens["--color-error-muted"], "light-dark(#BA4B651F, #E07C8D2E)");
  assert.equal(tokens["--color-on-accent"], "light-dark(#241E1C, #1A1615)");
  assert.equal(tokens["--color-data-categorical-blue"], "light-dark(#DD8461, #E8A182)");
});

test("the built theme, which the dashboard loads, is the source's", () => {
  const css = readFileSync(new URL("./site.css", import.meta.url), "utf8");
  for (const [name, value] of Object.entries(siteTheme.tokens).filter(([at]) =>
    /color|shadow/.test(at),
  )) {
    assert.equal(builtTheme.tokens[name], value, name);
    assert.ok(css.includes(`${name}: ${value};`), `site.css: ${name}`);
  }
});

// Only the numbered data ramps, which no chart uses, may keep the library's colours: any other
// token this theme misses would show as a stray grey or blue.
test("every colour token of the library is set", () => {
  const library = readFileSync(
    new URL("../../../node_modules/@astryxdesign/core/dist/astryx.css", import.meta.url),
    "utf8",
  );
  const names = new Set([...library.matchAll(/(--color-[\w-]+):/g)].map(([, name = ""]) => name));
  const missing = [...names].filter(
    (name) => !/^--color-data-\w+-\d$/.test(name) && !(name in siteTheme.tokens),
  );
  assert.ok(names.size > 100);
  assert.deepEqual(missing, []);
});
