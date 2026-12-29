#!/usr/bin/env node
// Browser check of flows the unit tests cannot reach: the built pages served by `vite preview`
// against the mock server, with the states the mock lacks made at the network. Starts both itself.
// The flows run side by side, each worker with a browser and a preview port of its own, and each
// flow on a mock server nothing has written to.
//
//   npx vite build && CHROME_PATH=/usr/bin/google-chrome-stable node scripts/flows-check.mjs [name]
import { availableParallelism } from "node:os";
import { chromium } from "playwright-core";
import { mockServer, open, preview, stop, visit } from "./flows-kit.mjs";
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

const WORKERS = Math.min(6, availableParallelism());
// Stops a flow that hangs. Each step has its own, shorter limit in flows-kit.mjs.
const LIMIT = 60_000;
const queue = Object.entries({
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
}).filter(([name]) => name.includes(process.argv[2] ?? ""));
const total = queue.length;
const failed = [];
const started = Date.now();

async function run(browser, base, port, [name, flow]) {
  const begun = Date.now();
  let close;
  let timer;
  try {
    close = await mockServer(port, flow.mock);
    const env = {
      base,
      open: (hash, options) => open(browser, base, hash, options),
      visit: (hash, options) => visit(browser, base, hash, options),
    };
    const late = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`no end after ${LIMIT / 1000} s`)), LIMIT);
    });
    await Promise.race([flow(env), late]);
    console.log(`ok    ${name} (${((Date.now() - begun) / 1000).toFixed(1)} s)`);
  } catch (e) {
    failed.push(name);
    console.log(`FAIL  ${name}\n      ${e.message.split("\n").slice(0, 8).join("\n      ")}`);
  } finally {
    clearTimeout(timer);
    await Promise.all(browser.contexts().map((context) => context.close()));
    await close?.();
  }
}

async function worker(index) {
  const port = 4960 + index;
  const base = await preview(4930 + index, port);
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome-stable",
    headless: true,
  });
  try {
    for (let next = queue.shift(); next; next = queue.shift()) {
      await run(browser, base, port, next);
    }
  } finally {
    await browser.close();
  }
}

try {
  await Promise.all(Array.from({ length: Math.min(WORKERS, total) }, (_, i) => worker(i)));
} finally {
  stop();
}
console.log(
  `${total - failed.length}/${total} flows passed in ${Math.round((Date.now() - started) / 1000)} s`,
);
process.exit(failed.length || !total ? 1 : 0);
