// Stands in for src/lib/passkey.ts in the demo: a browser that takes a moment and then says yes. It
// holds the passkey it made last, or before that the mock's first one.
let held = "demo";

const asked = (signal) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, 900);
    signal.addEventListener("abort", () => (clearTimeout(timer), reject(signal.reason)));
  });

export const hasPasskeys = () => true;

export async function createPasskey(options, signal) {
  await asked(signal);
  held = options.challenge;
  return { id: held };
}

export async function getPasskey(_options, signal) {
  await asked(signal);
  return { id: held };
}
