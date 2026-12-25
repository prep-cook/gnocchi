// Starts the mock server for its tests.
import { spawn } from "node:child_process";

/** Starts the mock with no accounts, or as `args` say; `nodeArgs` are Node's own. */
export async function startMock(args = ["--accounts", "0"], nodeArgs = []) {
  const child = spawn(
    process.execPath,
    [...nodeArgs, new URL("./server.mjs", import.meta.url).pathname, ...args, "--quiet"],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  let output = "";
  const ready = new Promise((resolve, reject) => {
    child.on("error", reject);
    child.stderr.on("data", (chunk) => {
      output += chunk;
    });
    child.on("exit", (code) => reject(new Error(`mock exited ${code}: ${output}`)));
    child.stdout.on("data", (chunk) => {
      output += chunk;
      const match = /listening (http:\/\/[^ ]+)/.exec(output);
      if (match) resolve(match[1]);
    });
  });
  try {
    return { child, base: await ready };
  } catch (error) {
    child.kill();
    throw error;
  }
}
