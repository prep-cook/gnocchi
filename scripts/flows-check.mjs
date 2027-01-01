#!/usr/bin/env node
// Browser check of flows the unit tests cannot reach: the built pages served by `vite preview`
// against the mock server, with the states the mock lacks made at the network. Starts both itself.
//
//   npx vite build && CHROME_PATH=/usr/bin/google-chrome-stable node scripts/flows-check.mjs [name]
import { mockServer, open, visit } from "./flows-kit.mjs";
import { runFlows } from "./flows-run.mjs";
import { singleFlows } from "./flows-account.mjs";
import { accountFlows } from "./flows-accounts.mjs";
import { ownFlows } from "./flows-accounts-fields.mjs";
import { configFlows } from "./flows-config.mjs";
import { connectFlows } from "./flows-connect.mjs";
import { creditFlows } from "./flows-credits.mjs";
import { faultFlows } from "./flows-faults.mjs";
import { keyFlows } from "./flows-keys.mjs";
import { lookupFlows } from "./flows-lookup.mjs";
import { moreFlows } from "./flows-more.mjs";
import { passkeyFlows } from "./flows-passkeys.mjs";
import { phoneFlows } from "./flows-phone.mjs";
import { priceFlows } from "./flows-prices.mjs";
import { quotaFlows } from "./flows-quota.mjs";
import { recordFlows } from "./flows-records.mjs";
import { rowFlows } from "./flows-rows.mjs";
import { selectionFlows } from "./flows-selection.mjs";
import { sessionFlows } from "./flows-session.mjs";
import { settingsFlows } from "./flows-settings.mjs";
import { shellFlows } from "./flows-shell.mjs";

const flows = {
  ...shellFlows,
  ...sessionFlows,
  ...accountFlows,
  ...singleFlows,
  ...creditFlows,
  ...quotaFlows,
  ...ownFlows,
  ...selectionFlows,
  ...connectFlows,
  ...configFlows,
  ...priceFlows,
  ...keyFlows,
  ...lookupFlows,
  ...recordFlows,
  ...rowFlows,
  ...settingsFlows,
  ...passkeyFlows,
  ...moreFlows,
  ...faultFlows,
  ...phoneFlows,
};

const isPassed = await runFlows("flows", flows, async ({ browser, base, port, flow }) => ({
  close: await mockServer(port, flow.mock),
  env: {
    base,
    open: (hash, options) => open(browser, base, hash, options),
    visit: (hash, options) => visit(browser, base, hash, options),
  },
}));
process.exit(isPassed ? 0 : 1);
