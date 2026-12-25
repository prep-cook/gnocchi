import { label } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import type { Source } from "./summary.ts";

/** A source's name: the provider, marked when its requests went through provider keys. */
export const sourceName = (s: Source) =>
  s.via === "accounts"
    ? label(s.provider)
    : t("usage.sources.keys", { provider: label(s.provider) });
