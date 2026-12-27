/** The providers an account of signs in with, on the provider's own page. */
export const signInProviders = [
  "claude",
  "codex",
  "antigravity",
  "xai",
  "devin",
  "meta",
  "kimi",
  "kimi-ai",
  "copilot",
];

/** Whether the connect wizard has a step of its own for an account of `provider`. */
export const canConnect = (provider: string) =>
  provider === "vertex" || signInProviders.includes(provider);
