import { label } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import type { Source } from "./summary.ts";

/** A source's name in the current language: the provider, and what its requests went through. */
export const sourceName = (s: Source) =>
  s.via === "accounts"
    ? t("usage.sources.accounts", { provider: label(s.provider) })
    : t("usage.sources.keys", { provider: label(s.provider) });
