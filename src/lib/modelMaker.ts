/** The provider whose mark a model carries, by how its maker names models. */
const makers: [name: RegExp, provider: string][] = [
  [/^claude/, "claude"],
  [/^(gpt|chatgpt|codex|o\d)/, "openai"],
  [/^gemini/, "gemini"],
  [/^grok/, "xai"],
  [/^kimi/, "kimi"],
  [/^qwen/, "qwen"],
  [/^devin/, "devin"],
];
export const makerOf = (model: string) =>
  makers.find(([name]) => name.test(model.toLowerCase()))?.[1] ?? "";
