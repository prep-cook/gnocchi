// Runs browser flows side by side: each worker has a browser and a preview of the built dashboard of
// its own, and each flow a server that nothing has written to.
import { availableParallelism } from "node:os";
import { chromium } from "playwright-core";
import { preview, stop } from "./flows-kit.mjs";

const WORKERS = Math.min(6, availableParallelism());
// Stops a flow that hangs. Each step has its own, shorter limit in flows-kit.mjs.
const LIMIT = 60_000;

async function run({ browser, base, port, serve, failed }, [name, flow]) {
  const begun = Date.now();
  let server;
  let timer;
  try {
    server = await serve({ browser, base, port, flow });
    const late = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`no end after ${LIMIT / 1000} s`)), LIMIT);
    });
    await Promise.race([flow(server.env), late]);
    await server.check?.();
    console.log(`ok    ${name} (${((Date.now() - begun) / 1000).toFixed(1)} s)`);
  } catch (e) {
    failed.push(name);
    console.log(`FAIL  ${name}\n      ${e.message.split("\n").slice(0, 8).join("\n      ")}`);
    const at = /scripts\/[^\s)]+\.mjs:\d+/g;
    console.log(`      at ${(e.stack.match(at) ?? ["?"]).slice(0, 4).join(" < ")}`);
  } finally {
    clearTimeout(timer);
    await Promise.all(browser.contexts().map((context) => context.close()));
    await server?.close();
  }
}

/** `first` and `then` are the queue's two parts: the second waits until the first has `begun` it. */
async function worker(index, { first, then, begin, begun }, serve, failed) {
  const port = 4960 + index;
  const base = await preview(4930 + index, port);
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome-stable",
    headless: true,
  });
  const take = async (queue) => {
    for (let next = queue.shift(); next; next = queue.shift())
      await run({ browser, base, port, serve, failed }, next);
  };
  try {
    if (index === 0) {
      await take(first);
      begin();
    }
    await begun;
    await take(then);
  } finally {
    await browser.close();
  }
}

/**
 * Runs those of `flows` whose name holds the command line's argument, prints how each ended and
 * resolves with whether all passed. `serve` starts a flow's server on `port` and resolves with what
 * the flow gets (`env`), what has to hold after it (`check`) and how the server ends (`close`).
 * A flow marked `isAlone` runs before the others, while no other flow has a server.
 */
export async function runFlows(what, flows, serve) {
  const queue = Object.entries(flows).filter(([name]) => name.includes(process.argv[2] ?? ""));
  const total = queue.length;
  const failed = [];
  const started = Date.now();
  let begin;
  const begun = new Promise((resolve) => (begin = resolve));
  const parts = {
    first: queue.filter(([, flow]) => flow.isAlone),
    then: queue.filter(([, flow]) => !flow.isAlone),
    begin,
    begun,
  };
  try {
    const workers = Array.from({ length: Math.min(WORKERS, total) }, (_, i) =>
      worker(i, parts, serve, failed),
    );
    await Promise.all(workers);
  } finally {
    stop();
  }
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(`${total - failed.length}/${total} ${what} passed in ${seconds} s`);
  return total > 0 && failed.length === 0;
}
