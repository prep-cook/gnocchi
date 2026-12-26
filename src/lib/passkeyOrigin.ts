/**
 * Whether browsers offer passkeys at `value` and the server takes it for the setting: HTTPS with a
 * host name, or plain HTTP on localhost, written as a browser sends it in Origin.
 */
export function isPasskeyOrigin(value: string) {
  if (!URL.canParse(value)) return false;
  const { protocol, hostname, origin } = new URL(value);
  const isAddress = hostname.startsWith("[") || /^\d+(\.\d+){3}$/.test(hostname);
  const isSecure = protocol === "https:" || (protocol === "http:" && hostname === "localhost");
  return isSecure && !isAddress && origin === value;
}
