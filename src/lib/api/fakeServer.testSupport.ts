// Stand-ins for API tests: a fetch that records each request and answers from `answer`, the page's
// address and its localStorage.
export type Sent = {
  method: string;
  url: URL;
  headers: Record<string, string>;
  credentials: RequestCredentials | undefined;
  body: unknown;
};

/** A localStorage that holds what it is given in `stored`. */
function fakeStorage(stored: Map<string, string>) {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (name: string) => stored.get(name) ?? null,
      setItem: (name: string, value: string) => void stored.set(name, value),
      removeItem: (name: string) => void stored.delete(name),
    },
  });
}

export function fakeServer(href = "http://cpa.test/management.html") {
  const sent: Sent[] = [];
  const stored = new Map<string, string>();
  fakeStorage(stored);
  const server = {
    sent,
    /** What the page keeps in localStorage. */
    stored,
    answer: (_: Sent): Response | Promise<Response> => Response.json({}),
  };
  Object.assign(globalThis, { location: { href } });
  globalThis.fetch = async (input, init = {}) => {
    const body = typeof init.body === "string" ? tryJson(init.body) : init.body;
    const s: Sent = {
      method: init.method ?? "GET",
      url: new URL(String(input)),
      headers: init.headers as Record<string, string>,
      credentials: init.credentials,
      body,
    };
    sent.push(s);
    if (init.signal?.aborted) throw init.signal.reason;
    return server.answer(s);
  };
  return server;
}

const tryJson = (text: string) => {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};
