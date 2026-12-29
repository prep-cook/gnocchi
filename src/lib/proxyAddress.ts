// A proxy as the server takes it, one URL, and as a form asks for it, an address and a login.

/** What the server writes in place of a secret; sent back, the stored one stays. */
export const MASK = "$secret";

/**
 * A proxy as typed. A masked `password` is the stored one, which no page has; a masked `address` is
 * a stored proxy that the server does not show at all.
 */
export type ProxyFields = { address: string; user: string; password: string };

export const noProxy: ProxyFields = { address: "", user: "", password: "" };

/** An address the server can send requests through, or the words that turn a proxy off. */
export function isProxyAddress(value: string) {
  if (!value || /^(direct|none)$/i.test(value)) return true;
  // The parser puts in slashes that are missing; the server does not.
  if (!/^(https?|socks5h?):\/\//i.test(value) || !URL.canParse(value)) return false;
  return new URL(value).host !== "";
}

export const isUnreadable = ({ address }: ProxyFields) => address === MASK;

/** Whether a login can go with the address: not with none, and not with the words for no proxy. */
export const takesLogin = ({ address }: ProxyFields) =>
  address !== MASK && !/^(direct|none)?$/i.test(address.trim());

export const isSameProxy = (a: ProxyFields, b: ProxyFields) =>
  a.address.trim() === b.address.trim() && a.user === b.user && a.password === b.password;

/** Percent escapes as text; those that are no UTF-8 stay as they are. */
const decoded = (text: string) =>
  text.replace(/(%[0-9a-f]{2})+/gi, (bytes) => {
    try {
      return decodeURIComponent(bytes);
    } catch {
      return bytes;
    }
  });

/** The fields of a proxy URL; a text without a login is an address as it is. */
export function splitProxy(url: string): ProxyFields {
  const text = url.trim();
  const plain = { ...noProxy, address: url };
  if (!text.includes("://") || !URL.canParse(text)) return plain;
  const { username, password } = new URL(text);
  if (!username && !password) return plain;
  const start = text.indexOf("://") + 3;
  const [authority] = text.slice(start).split(/[/?#]/, 1);
  return {
    address: text.slice(0, start) + text.slice(start + authority.lastIndexOf("@") + 1),
    user: decoded(username),
    password: decoded(password),
  };
}

/** Whether more than one key's worth was put into a text at once, over a part of it or all. */
export function isPasted(before: string, after: string): boolean {
  let start = 0;
  while (start < after.length && after[start] === before[start]) start++;
  let end = 0;
  const room = Math.min(before.length, after.length) - start;
  while (end < room && after.at(-1 - end) === before.at(-1 - end)) end++;
  return after.length - start - end > 1;
}

/** The fields as one URL. Without the user name it `was` stored with, a stored password goes too. */
export function joinProxy(fields: ProxyFields, was: ProxyFields = noProxy): string {
  const { user } = fields;
  const address = fields.address.trim();
  const start = address.indexOf("://") + 3;
  const password = fields.password === MASK && !user && was.user ? "" : fields.password;
  const isPlain = !takesLogin(fields) || start < 3 || (!user && !password);
  // A login that is still in the address is a whole one.
  if (isPlain || splitProxy(address).address !== address) return address;
  const secret = password === MASK ? MASK : encodeURIComponent(password);
  const login = encodeURIComponent(user) + (password && `:${secret}`);
  return `${address.slice(0, start)}${login}@${address.slice(start)}`;
}

/** Whether a proxy URL of the server leaves out a password, or everything. */
export const isMaskedProxy = (url: string) => url === MASK || splitProxy(url).password === MASK;

/**
 * The field that keeps the proxy from being saved. The server gives a stored password to the proxy
 * it was stored for alone, and with `isMoved` not even to that one.
 */
export function proxyProblem(
  fields: ProxyFields,
  was: ProxyFields,
  isMoved = false,
): "address" | "password" | undefined {
  if (!isMoved && isSameProxy(fields, was)) return undefined;
  const url = joinProxy(fields, was);
  if (!isProxyAddress(url)) return "address";
  return isMaskedProxy(url) ? "password" : undefined;
}

/** A proxy URL with dots for the password that was typed. */
export function dottedProxy(url: string): string {
  const fields = splitProxy(url);
  if (!fields.password || isMaskedProxy(url)) return url;
  return joinProxy({ ...fields, password: MASK }).replace(MASK, "•••");
}
