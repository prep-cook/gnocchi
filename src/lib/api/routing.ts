import { request } from "./client.ts";
import { routes } from "./routes.ts";

export type ModelDefinition = {
  id: string;
  object: string;
  created: number;
  owned_by: string;
  type: string;
  display_name?: string;
  name?: string;
  version?: string;
  description?: string;
  context_length?: number;
  max_completion_tokens?: number;
  input_token_limit?: number;
  output_token_limit?: number;
  supported_parameters?: string[];
  supports_web_search?: boolean;
  thinking?: {
    min?: number;
    max?: number;
    zero_allowed?: boolean;
    dynamic_allowed?: boolean;
    levels?: string[];
  };
};

/**
 * The model catalog of one channel (claude, codex, antigravity, kimi, xai, devin, copilot, meta,
 * vertex, gemini, aistudio).
 */
export const listModelDefinitions = (channel: string, signal?: AbortSignal) =>
  request<{ channel: string; models: ModelDefinition[] }>(routes.listModelDefinitions, {
    query: { channel },
    signal,
  });

/** Clear this server's local cooldown for one credential. Provider quota is not restored. */
export const resetCooldown = (id: string) =>
  request<{ models: string[] }>(routes.resetCooldown, { params: { id } });
