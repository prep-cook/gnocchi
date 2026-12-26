import { createContext, use } from "react";
import type { ProviderMessagesByLocale } from "@astryxdesign/core/i18n";
import { isLocale, loadLocale, type Locale } from "../lib/i18n.ts";

// The choices this dashboard keeps across reloads, beside the side nav's own. index.html reads the
// theme and locale keys before first paint and sets <html data-theme> and <html lang>, which the app
// then starts from.
const THEME_KEY = "cooker-theme";
const LOCALE_KEY = "cooker-locale";
const FOLDED_KEY = "cooker-folded-providers";

export type ThemeMode = "system" | "light" | "dark";

export function initialMode(): ThemeMode {
  const mode = document.documentElement.dataset.theme;
  return mode === "light" || mode === "dark" ? mode : "system";
}

export function initialLocale(): Locale {
  const lang = document.documentElement.lang;
  return isLocale(lang) ? lang : "en";
}

function store(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage may be blocked; the choice still applies until reload.
  }
}

/** The providers whose cards on Accounts are folded; none where storage is blocked. */
export function initialFolded(): Set<string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(FOLDED_KEY) ?? "[]");
    return new Set(Array.isArray(stored) ? stored.map(String) : []);
  } catch {
    return new Set();
  }
}

export const storeFolded = (folded: ReadonlySet<string>) =>
  store(FOLDED_KEY, folded.size ? JSON.stringify([...folded]) : null);

export const storeMode = (mode: ThemeMode) => store(THEME_KEY, mode === "system" ? null : mode);

export function storeLocale(locale: Locale) {
  store(LOCALE_KEY, locale);
  document.documentElement.lang = locale;
}

/**
 * Astryx's own strings for a locale, resolved once the app's own table for it is in too: both
 * callers (main.tsx before the first render, App before it switches) then show the locale whole.
 * English is built in; the Chinese catalogs load on demand. It rejects once both loads have ended
 * and one of them failed.
 */
export async function astryxMessages(locale: Locale): Promise<ProviderMessagesByLocale> {
  const [theirs, ours] = await Promise.allSettled([astryxCatalog(locale), loadLocale(locale)]);
  if (theirs.status === "rejected") throw theirs.reason;
  if (ours.status === "rejected") throw ours.reason;
  return theirs.value;
}

let switches = 0;

/** A file that fails to load meanwhile is a language file of a switch on an open page. */
export const isSwitchingLocale = () => switches > 0;

export async function switchMessages(locale: Locale) {
  switches += 1;
  try {
    return await astryxMessages(locale);
  } finally {
    switches -= 1;
  }
}

async function astryxCatalog(locale: Locale): Promise<ProviderMessagesByLocale> {
  if (locale === "zh-CN")
    return { "zh-CN": (await import("@astryxdesign/core/locales/zh-CN.generated.js")).default };
  if (locale === "zh-TW")
    return { "zh-TW": (await import("@astryxdesign/core/locales/zh-TW.generated.js")).default };
  return {};
}

type Preferences = {
  mode: ThemeMode;
  locale: Locale;
  setMode: (mode: ThemeMode) => void;
  setLocale: (locale: Locale) => void;
};

export const PreferencesContext = createContext<Preferences | null>(null);

export function usePreferences() {
  const value = use(PreferencesContext);
  if (!value) throw new Error("usePreferences outside PreferencesContext");
  return value;
}
