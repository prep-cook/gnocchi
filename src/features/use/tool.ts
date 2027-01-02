import type { ClientModel } from "../../lib/api/proxy.ts";
import { makerOf } from "../../lib/modelMaker.ts";
import { tools } from "../../lib/toolSetup.ts";

export type Tool = (typeof tools)[number];

const slug = (tool: Tool) => tool.toLowerCase().replaceAll(" ", "-");

/** The hash value of a tool, undefined for the first tool, which is what no value means. */
export const toolParam = (tool: Tool) => (tool === tools[0] ? undefined : slug(tool));

/** The tool a hash value names; anything unknown reads as the first tool. */
export const toolFromParam = (param: string | undefined): Tool =>
  tools.find((tool) => slug(tool) === param) ?? tools[0];

/** Whose models a tool's maker built it for; any other tool takes any model. */
const MAKER: Partial<Record<Tool, { owner: string; maker: string }>> = {
  "Claude Code": { owner: "anthropic", maker: "claude" },
  "Codex CLI": { owner: "openai", maker: "openai" },
  "OpenAI SDK": { owner: "openai", maker: "openai" },
  "Anthropic SDK": { owner: "anthropic", maker: "claude" },
};

const hasText = (kinds: string[] | undefined) =>
  !kinds?.length || kinds.some((kind) => kind.toLowerCase() === "text");

/** False for a model that the list says takes or answers no text: pictures, video, speech. */
const canChat = (model: ClientModel) =>
  hasText(model.supportedInputModalities) && hasText(model.supportedOutputModalities);

/** A maker's special models, a review model for one, are listed without limits. */
const hasLimits = (model: ClientModel) =>
  Number(!!(model.context_length || model.max_completion_tokens));

/** The model a tool's setup starts with: its maker's newest, else the first that can chat. */
export function proposedModel(models: ClientModel[], tool: Tool) {
  const able = models.filter(canChat);
  const own = MAKER[tool];
  // A relay's models belong to its group, so their own names say who made them; the sort keeps the
  // list's order where the times are equal or missing.
  const [newest] = own
    ? able
        .filter(
          ({ id, owned_by }) =>
            owned_by === own.owner || makerOf(id.slice(id.lastIndexOf("/") + 1)) === own.maker,
        )
        .sort((a, b) => hasLimits(b) - hasLimits(a) || (b.created ?? 0) - (a.created ?? 0))
    : [];
  return (newest ?? able[0] ?? models[0])?.id ?? "";
}
