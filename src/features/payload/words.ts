import { label } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import type { Action, LineError, Rule, RuleModel } from "./rules.ts";

const actionWords: Record<Action, () => string> = {
  default: () => t("payload.action.default"),
  override: () => t("payload.action.override"),
  filter: () => t("payload.action.filter"),
};
const effects: Record<Action, () => string> = {
  default: () => t("payload.effect.default"),
  override: () => t("payload.effect.override"),
  filter: () => t("payload.effect.filter"),
};
const lineErrorWords: Record<LineError, () => string> = {
  empty: () => t("payload.add.pathRequired"),
  repeated: () => t("payload.add.pathRepeated"),
};

export const actionWord = (action: Action) => actionWords[action]();
export const effectOf = (action: Action) => effects[action]();
export const lineErrorWord = (error: LineError) => lineErrorWords[error]();

export const joined = (names: readonly string[]) => names.join(t("payload.row.separator"));

/** Every model a rule applies to. */
export const modelNames = ({ models }: Rule) => joined(models.map((model) => model.name));

const protocolWord = ({ protocol }: RuleModel) =>
  protocol ? label(protocol) : t("payload.add.anyProtocol");

/** The protocol a rule is limited to; model by model where its models differ. */
export function protocolsOf(models: readonly RuleModel[]) {
  const words = [...new Set(models.map(protocolWord))];
  if (words.length < 2) return words.join("");
  return joined(
    models.map((model) =>
      t("payload.row.withProtocol", { model: model.name, protocol: protocolWord(model) }),
    ),
  );
}
