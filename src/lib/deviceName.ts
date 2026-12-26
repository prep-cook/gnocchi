import { t } from "./i18n.ts";

// The first match counts: Edge and Opera also name Chrome, every one of them names Safari, and
// Android names Linux.
const browsers: [name: string, pattern: RegExp][] = [
  ["Edge", /\bEdg(A|iOS)?\//],
  ["Opera", /\bOPR\//],
  ["Firefox", /\b(Firefox|FxiOS)\//],
  ["Chrome", /(Chrome|CriOS)\//],
  ["Safari", /\bSafari\//],
];
const systems: [name: string, pattern: RegExp][] = [
  ["iPhone", /\biPhone\b/],
  ["iPad", /\biPad\b/],
  ["Android", /\bAndroid\b/],
  ["ChromeOS", /\bCrOS\b/],
  ["Windows", /\bWindows\b/],
  ["macOS", /\bMacintosh\b/],
  ["Linux", /\bLinux\b/],
];

/** A name for a passkey made here, such as "Chrome on Windows"; empty for an unknown browser. */
export function deviceName(userAgent: string) {
  const found = (list: typeof browsers) => list.find(([, pattern]) => pattern.test(userAgent))?.[0];
  const browser = found(browsers);
  const system = found(systems);
  return browser && system ? t("passkeys.add.guess", { browser, system }) : "";
}
