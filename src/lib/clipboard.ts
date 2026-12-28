/**
 * Browsers have `navigator.clipboard` only on HTTPS and localhost, and the dashboard is often opened
 * as http://host:8317. The library's hook copies another way when a write is not allowed, but not
 * when there is no clipboard at all, so say the first.
 */
export function provideClipboard() {
  if (navigator.clipboard) return;
  const writeText = () => Promise.reject(new DOMException("No clipboard.", "NotAllowedError"));
  Object.defineProperty(navigator, "clipboard", { value: { writeText } });
}
