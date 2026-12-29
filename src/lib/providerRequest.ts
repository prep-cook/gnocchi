// A request to an account's provider: it goes through the server with the account's own token, and
// only after a press.
import { dataOf } from "./accountUsage.ts";
import { ApiError } from "./api/client.ts";
import type { Credential } from "./api/credentials.ts";
import { callProvider } from "./api/requests.ts";
import type { Data } from "./json.ts";

/** The provider answered with a status that refuses the request. */
export class ProviderRefusal extends Error {
  readonly status: number;
  readonly body: string;
  constructor(status: number, body: string) {
    super(`HTTP ${status}`);
    this.status = status;
    this.body = body;
  }
}

type Call = { method?: string; url: string; header: Record<string, string>; body?: Data };

/** The object the provider answers; anything else is a SyntaxError. */
export async function ask(
  a: Credential,
  { method = "GET", url, header, body }: Call,
): Promise<Data> {
  const answer = await callProvider({
    auth_index: a.auth_index,
    method,
    url,
    header,
    ...(body && { data: JSON.stringify(body) }),
  });
  if (answer.status_code < 200 || answer.status_code >= 300)
    throw new ProviderRefusal(answer.status_code, answer.body);
  const data = dataOf(JSON.parse(answer.body));
  if (!data) throw new SyntaxError("not an object");
  return data;
}

/**
 * Whether a failed request may still have been carried out: no answer came, or none that says so. A
 * refusal below 500, the provider's or the server's, did nothing, but for a 408: it only ends the wait.
 */
export const isUnclear = (error: unknown) =>
  !(error instanceof ProviderRefusal || error instanceof ApiError) ||
  error.status === 408 ||
  error.status >= 500;
