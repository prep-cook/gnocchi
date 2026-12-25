import { label } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { fieldsOf, type Action, type LineError, type Rule, type RuleModel } from "./rules.ts";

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

const joined = (names: readonly string[]) => names.join(t("payload.row.separator"));

const modelWord = ({ name }: RuleModel) => name || t("payload.row.noModel");

/** Every model a rule applies to; never empty, since it is the link that opens the rule. */
export const modelNames = ({ models }: Rule) =>
  joined((models ?? []).map(modelWord)) || t("payload.row.noModel");

/** Every field a rule changes, or that it has none. */
export const fieldNames = (rule: Rule) => joined(fieldsOf(rule)) || t("payload.row.noFields");

const protocolWord = ({ protocol }: RuleModel) =>
  protocol ? label(protocol) : t("payload.add.anyProtocol");

/** The protocol a rule is limited to; model by model where its models differ. */
export function protocolsOf(models: readonly RuleModel[]) {
  const words = [...new Set(models.map(protocolWord))];
  if (words.length < 2) return words.join("");
  return joined(
    models.map((model) =>
      t("payload.row.withProtocol", { model: modelWord(model), protocol: protocolWord(model) }),
    ),
  );
}
