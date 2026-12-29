// What the provider's answers say of a Claude account's plan and usage resets.
import {
  byExpiry,
  counted,
  dataOf,
  expiryOf,
  listOf,
  textOf,
  type AccountUsage,
  type UsageReset,
} from "./accountUsage.ts";
import type { Data } from "./json.ts";

/** The plan that a profile names; undefined where it names none. */
export function claudePlan(profile: Data): string | undefined {
  const organization = dataOf(profile.organization);
  if (
    organization?.organization_type === "claude_team" &&
    organization.subscription_status === "active"
  )
    return "Team";
  const tier = textOf(organization?.rate_limit_tier);
  if (tier.endsWith("claude_max_20x")) return "Max 20x";
  if (tier.endsWith("claude_max_5x")) return "Max 5x";
  const { has_claude_max: hasMax, has_claude_pro: hasPro } = dataOf(profile.account) ?? {};
  if (hasMax === true) return "Max";
  if (hasPro === true) return "Pro";
  return hasMax === false && hasPro === false ? "Free" : undefined;
}

/** The organization whose limits a reset clears. */
export const organizationOf = (profile: Data) => textOf(dataOf(profile.organization)?.uuid);

function waitOf(grant: Data, isAtLimit: boolean): UsageReset["waits"] {
  if (grant.paused === true) return "other";
  if (grant.use_requires_limit !== false && !isAtLimit) return "limit";
  return grant.usable_now === true ? undefined : "other";
}

/** The usage resets left, each with why it has to wait. A grant can hold several. */
export function claudeResets(
  answer: Data,
  now = Date.now(),
): Pick<AccountUsage, "resets" | "list"> {
  const program = dataOf(answer.cedar_ember);
  if (program?.eligible === false) return { resets: 0, list: [] };
  if (program?.eligible !== true || !Array.isArray(program.grants)) return {};
  const known = listOf(program.grants).flatMap((each) => {
    const grant = dataOf(each);
    const id = textOf(grant?.id);
    if (!grant || !id || typeof grant.resets_left !== "number") return [];
    const waits = waitOf(grant, program.at_limit === true);
    const expires = expiryOf(grant.ends_at);
    return [{ id, expires, left: grant.resets_left, ...(waits && { waits }) }];
  });
  if (program.grants.length && !known.length) return {};
  return counted(
    byExpiry(
      known.filter(({ left }) => left > 0),
      now,
    ),
  );
}
