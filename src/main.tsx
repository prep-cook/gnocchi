import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import type { ProviderMessagesByLocale } from "@astryxdesign/core/i18n";
import "./themes/layers.css";
import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import { App } from "./app/App.tsx";
import { astryxMessages, initialLocale, isSwitchingLocale } from "./app/preferences.ts";
import { hideClosedLayers } from "./components/closedLayers.ts";
import { provideClipboard } from "./lib/clipboard.ts";

provideClipboard();
hideClosedLayers();

// A new build replaces the old one's chunks, and a tab opened before it gets the HTML page for
// them: the next lazy page or dialog fails to load. Reload once to pick up the new build; the
// stored time stops a loop when the chunk is missing for another reason. A switch of language says
// that it failed instead: a reload would drop what is typed and not saved.
window.addEventListener("vite:preloadError", (event) => {
  if (isSwitchingLocale()) return;
  const key = "cooker.reloadedForBuild";
  try {
    const last = Number(sessionStorage.getItem(key) ?? 0);
    if (Date.now() - last < 10_000) return;
    sessionStorage.setItem(key, String(Date.now()));
  } catch {
    return;
  }
  event.preventDefault();
  location.reload();
});

// A Chinese page starts with Astryx's Chinese strings, so nothing is drawn first in English. Where
// a language file cannot be fetched it starts in English, and the stored choice stays.
const messages = await astryxMessages(initialLocale()).catch((): ProviderMessagesByLocale => {
  document.documentElement.lang = "en";
  return {};
});

createRoot(document.getElementById("app")!).render(
  <StrictMode>
    <App messages={messages} />
  </StrictMode>,
);
