import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./themes/layers.css";
import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import { App } from "./app/App.tsx";
import { astryxMessages, initialLocale } from "./app/preferences.ts";

// A new build replaces the old one's chunks, and a tab opened before it gets the HTML page for
// them: the next lazy page or dialog fails to load. Reload once to pick up the new build; the
// stored time stops a loop when the chunk is missing for another reason.
window.addEventListener("vite:preloadError", (event) => {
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

// A Chinese page starts with Astryx's Chinese strings, so nothing is drawn first in English.
const messages = await astryxMessages(initialLocale());

createRoot(document.getElementById("app")!).render(
  <StrictMode>
    <App messages={messages} />
  </StrictMode>,
);
