// Why each item needs a person and what to do about it, in the current language.
import { nextOf, statusOf } from "../../components/accountWords.ts";
import { credName, provider, sum, upstreamMessage, type Buckets } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { fixOf, isDenied, type AccountItem, type Item, type KeyItem } from "../../lib/attention.ts";

export const nameOf = (item: Item) =>
  item.kind === "account" ? credName(item.account) : item.entry.name;

/** The provider whose mark stands before the row. */
export const markOf = (item: Item) =>
  item.kind === "account" ? provider(item.account) : item.entry.family;

export function reasonOf(item: Item) {
  if (item.kind === "account")
    return isDenied(item) ? t("attention.reason.denied") : statusOf(item.view);
  if (item.show === "noKeys") return t("attention.reason.noKeys");
  if (item.show === "noModels") return t("attention.reason.noModels");
  return t("attention.reason.failing");
}

export function accountNote(item: AccountItem) {
  const fix = fixOf(item);
  if (fix === "replace") return t("attention.note.unsupported");
  if (fix !== "retry") return nextOf(item.view, item.account);
  return upstreamMessage(item.account) ? t("attention.note.reply") : t("attention.note.noReply");
}

export const keyNote = ({ show }: KeyItem) =>
  show === "failing" ? t("attention.note.failing") : t("attention.note.unused");

/** The key page is where a group's keys and models are changed. */
export function keyFix({ show }: KeyItem) {
  if (show === "noKeys") return t("attention.fix.addKey");
  return show === "noModels" ? t("attention.fix.addModels") : t("attention.fix.replaceKey");
}

/** The traffic the server reports, as one fact; none when it reports nothing. */
export const trafficFacts = (traffic: Buckets | null) =>
  traffic
    ? ([
        [
          t("attention.facts.recent"),
          t("attention.facts.requests", { total: sum(traffic.total), failed: sum(traffic.failed) }),
        ],
      ] as const)
    : undefined;
