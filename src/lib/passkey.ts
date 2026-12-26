// The browser's passkey calls and nothing else: the demo, whose page has no authenticator to ask,
// puts tools/demo/passkey.mjs in this module's place. Options and answers are in WebAuthn's JSON
// form, which the server writes and reads.

/** Whether this browser takes the server's options. Outside HTTPS and localhost none does. */
export const hasPasskeys = () =>
  typeof PublicKeyCredential === "function" && "parseRequestOptionsFromJSON" in PublicKeyCredential;

function answerOf(credential: Credential | null): unknown {
  // Null is for the kinds of credential a page may ask for silently; a passkey is not one of them.
  if (!credential) throw new DOMException("No credential", "NotAllowedError");
  return (credential as PublicKeyCredential).toJSON();
}

/** Asks for a new passkey; rejects with the browser's DOMException when there is none. */
export async function createPasskey(options: unknown, signal: AbortSignal) {
  const publicKey = PublicKeyCredential.parseCreationOptionsFromJSON(
    options as PublicKeyCredentialCreationOptionsJSON,
  );
  return answerOf(await navigator.credentials.create({ publicKey, signal }));
}

/** Asks for one of the passkeys this device holds for the address; rejects as `createPasskey`. */
export async function getPasskey(options: unknown, signal: AbortSignal) {
  const publicKey = PublicKeyCredential.parseRequestOptionsFromJSON(
    options as PublicKeyCredentialRequestOptionsJSON,
  );
  return answerOf(await navigator.credentials.get({ publicKey, signal }));
}
