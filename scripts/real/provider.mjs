// A provider on loopback for the journeys against a real server. It answers OpenAI Chat and
// Responses, Claude Messages and Gemini's generateContent and Interactions, whole or streamed, and a
// model list, and keeps what it received.
import { createServer } from "node:http";

/** The tokens every answer counts. */
export const TOKENS = { input: 1_000, output: 500 };
const TEXT = "Hello from the provider";
/** What the provider answers in place of a reply while `fails` holds the status. */
const WORDS = { 401: "bad key", 429: "slow down", 500: "broken" };
const MODELS = ["real-model", "real-model-2", "real-model-3"];

const sse = (events) =>
  events
    .map((data) => `${data.type ? `event: ${data.type}\n` : ""}data: ${JSON.stringify(data)}\n\n`)
    .join("");

function chat({ model, stream }) {
  const usage = {
    prompt_tokens: TOKENS.input,
    completion_tokens: TOKENS.output,
    total_tokens: TOKENS.input + TOKENS.output,
  };
  const head = { id: "chatcmpl-1", created: 1_790_000_000, model };
  const message = { role: "assistant", content: TEXT };
  const whole = { ...head, object: "chat.completion", usage };
  if (!stream) return { ...whole, choices: [{ index: 0, message, finish_reason: "stop" }] };
  const part = { ...head, object: "chat.completion.chunk" };
  return `${sse([
    { ...part, choices: [{ index: 0, delta: message, finish_reason: null }] },
    { ...part, choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage },
  ])}data: [DONE]\n\n`;
}

function responses({ model, stream }) {
  const content = [{ type: "output_text", text: TEXT, annotations: [] }];
  const item = { type: "message", id: "msg_1", status: "completed", role: "assistant", content };
  const response = {
    id: "resp_1",
    object: "response",
    created_at: 1_790_000_000,
    status: "completed",
    model,
    output: [item],
    usage: {
      input_tokens: TOKENS.input,
      output_tokens: TOKENS.output,
      total_tokens: TOKENS.input + TOKENS.output,
    },
  };
  if (!stream) return response;
  const begun = { ...response, status: "in_progress", output: [], usage: null };
  const at = { item_id: item.id, output_index: 0, content_index: 0 };
  return sse([
    { type: "response.created", response: begun },
    { type: "response.output_item.added", output_index: 0, item: { ...item, content: [] } },
    { type: "response.output_text.delta", ...at, delta: TEXT },
    { type: "response.output_text.done", ...at, text: TEXT },
    { type: "response.output_item.done", output_index: 0, item },
    { type: "response.completed", response },
  ]);
}

function messages({ model, stream }) {
  const usage = { input_tokens: TOKENS.input, output_tokens: TOKENS.output };
  const message = { id: "msg_1", type: "message", role: "assistant", model, stop_sequence: null };
  const text = { type: "text", text: TEXT };
  if (!stream) return { ...message, content: [text], stop_reason: "end_turn", usage };
  const begun = { ...message, content: [], stop_reason: null, usage: { ...usage, output_tokens: 1 } };
  const end = { stop_reason: "end_turn", stop_sequence: null };
  return sse([
    { type: "message_start", message: begun },
    { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
    { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: TEXT } },
    { type: "content_block_stop", index: 0 },
    { type: "message_delta", delta: end, usage: { output_tokens: TOKENS.output } },
    { type: "message_stop" },
  ]);
}

function generateContent(model, isStream) {
  const whole = {
    candidates: [
      { index: 0, content: { role: "model", parts: [{ text: TEXT }] }, finishReason: "STOP" },
    ],
    usageMetadata: {
      promptTokenCount: TOKENS.input,
      candidatesTokenCount: TOKENS.output,
      totalTokenCount: TOKENS.input + TOKENS.output,
    },
    modelVersion: model,
  };
  return isStream ? sse([whole]) : whole;
}

function interactions({ model, stream }) {
  const total = TOKENS.input + TOKENS.output;
  const usage = {
    total_input_tokens: TOKENS.input,
    total_output_tokens: TOKENS.output,
    total_tokens: total,
  };
  const head = { id: "int_1", object: "interaction", model };
  const step = { type: "model_output", content: [{ type: "text", text: TEXT }] };
  const whole = { ...head, status: "completed", steps: [step], usage };
  if (!stream) return whole;
  return sse([
    { event_type: "interaction.created", interaction: { ...head, status: "in_progress" } },
    { event_type: "step.start", index: 0, step: { type: "model_output" } },
    { event_type: "step.delta", index: 0, delta: { type: "text", text: TEXT } },
    { event_type: "step.stop", index: 0 },
    { event_type: "interaction.completed", interaction: whole },
  ]);
}

const modelList = (path) =>
  path.startsWith("/v1beta/")
    ? { models: MODELS.map((id) => ({ name: `models/${id}`, displayName: id })) }
    : { object: "list", data: MODELS.map((id) => ({ id, object: "model", type: "model" })) };

/** The reply to a request, as an object or as the text of a stream; undefined for no such route. */
function replyTo(method, path, body) {
  if (method === "GET" && path.endsWith("/models")) return modelList(path);
  if (path.endsWith("/chat/completions")) return chat(body);
  if (path.endsWith("/responses")) return responses(body);
  if (path.endsWith("/messages")) return messages(body);
  if (path.endsWith("/interactions")) return interactions(body);
  const [, model, call] = /\/models\/([^:]+):(\w+)$/.exec(path) ?? [];
  if (call === "generateContent") return generateContent(model, false);
  if (call === "streamGenerateContent") return generateContent(model, true);
  return undefined;
}

/** The model a request names, in its body or, for Gemini, in its path. */
const modelOf = (path, body) => body.model ?? /\/models\/([^:]+):/.exec(path)?.[1];

/** Starts a provider. While `fails` holds a status, every request but the model list gets it. */
export async function startProvider() {
  const provider = { url: "", fails: 0, received: [] };
  const server = createServer(async (request, response) => {
    let text = "";
    for await (const chunk of request) text += chunk;
    const { pathname } = new URL(request.url, "http://provider");
    const { method, headers } = request;
    const body = text ? JSON.parse(text) : {};
    const model = modelOf(pathname, body);
    // A client that takes this server for its proxy names the whole address.
    const isProxied = request.url.startsWith("http:");
    provider.received.push({ method, path: pathname, isProxied, headers, body, model });
    const send = (status, reply, more) => {
      const isStream = typeof reply === "string";
      const type = isStream ? "text/event-stream" : "application/json";
      response.writeHead(status, { "content-type": type, ...more });
      response.end(isStream ? reply : JSON.stringify(reply));
    };
    const { fails } = provider;
    if (fails && method !== "GET") {
      const error = { type: "provider_error", code: "provider_error", message: WORDS[fails] };
      return send(fails, { type: "error", error }, fails === 429 ? { "retry-after": "600" } : {});
    }
    const reply = replyTo(method, pathname, body);
    send(reply ? 200 : 404, reply ?? { error: { message: `no route ${method} ${pathname}` } });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  provider.url = `http://127.0.0.1:${server.address().port}`;
  provider.close = () => {
    server.closeAllConnections();
    server.close();
  };
  return provider;
}
