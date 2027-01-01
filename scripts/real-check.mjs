#!/usr/bin/env node
// Browser check of the dashboard against the released server: the built pages served by `vite
// preview` in front of a server and a provider started for each journey. No answer of the server is
// rewritten; what a page did is checked by a request to the server or at the provider.
//
//   npx vite build && COOKER_BIN=<path> CHROME_PATH=<path> node scripts/real-check.mjs [name]
import { runFlows } from "./flows-run.mjs";
import { accessJourneys } from "./real/access.mjs";
import { accountJourneys } from "./real/accounts.mjs";
import { connectJourneys } from "./real/connect.mjs";
import { keyJourneys } from "./real/keys.mjs";
import { serveJourney, skipped } from "./real/kit.mjs";
import { modelJourneys } from "./real/models.mjs";
import { pageJourneys } from "./real/pages.mjs";
import { providerJourneys } from "./real/providers.mjs";
import { settingsJourneys } from "./real/settings.mjs";
import { startJourneys } from "./real/start.mjs";
import { trafficJourneys } from "./real/traffic.mjs";

const journeys = {
  // The longest first, so that none of them is left to run alone at the end.
  ...pageJourneys,
  ...connectJourneys,
  ...startJourneys,
  ...providerJourneys,
  ...accountJourneys,
  ...keyJourneys,
  ...modelJourneys,
  ...trafficJourneys,
  ...settingsJourneys,
  ...accessJourneys,
};

const isPassed = await runFlows("journeys", journeys, serveJourney);
console.log(`${skipped.length} steps skipped${skipped.map((step) => `\n      ${step}`).join("")}`);
process.exit(isPassed ? 0 : 1);
