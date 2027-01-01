#!/usr/bin/env node
// Browser check of the dashboard against the released server: the built pages served by `vite
// preview` in front of a server and a provider started for each journey. No answer of the server is
// rewritten; what a page did is checked by a request to the server or at the provider.
//
//   npx vite build && COOKER_BIN=<path> CHROME_PATH=<path> node scripts/real-check.mjs [name]
import { readFileSync } from "node:fs";
import { stop } from "./flows-kit.mjs";
import { runFlows } from "./flows-run.mjs";
import { accessJourneys } from "./real/access.mjs";
import { accountJourneys } from "./real/accounts.mjs";
import { connectJourneys } from "./real/connect.mjs";
import { keyJourneys } from "./real/keys.mjs";
import { serveJourney } from "./real/kit.mjs";
import { modelJourneys } from "./real/models.mjs";
import { pageJourneys } from "./real/pages.mjs";
import { providerJourneys } from "./real/providers.mjs";
import { manage, startCooker } from "./real/server.mjs";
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

const contract = new URL("../contract/cooker.json", import.meta.url);
const { apiVersion } = JSON.parse(readFileSync(contract, "utf8"));
const spoken = await startCooker(4960)
  .then(({ origin }) => manage(origin, "GET", "/admin"))
  .then(({ body }) => body.versions.at(-1).version)
  .finally(stop);
// A server answers 406 to a dashboard of any other version. The dashboard for a new version comes
// out before the server that embeds it, so until then there is no released server to try.
if (spoken !== apiVersion) {
  console.log(`no journey run: the server speaks API ${spoken}, this dashboard ${apiVersion}`);
  process.exit(0);
}
process.exit((await runFlows("journeys", journeys, serveJourney)) ? 0 : 1);
