/**
 * Raw input, a documented exception (REQUIREMENTS.md): the username a password manager files the
 * management key under, as Chromium's guidance for single-field sign-in forms asks. Astryx's
 * VisuallyHidden is a span and must not wrap a control.
 */
export function SavedUsername() {
  return (
    <input
      type="text"
      name="username"
      autoComplete="username"
      value={location.host}
      readOnly
      hidden
    />
  );
}
