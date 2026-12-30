export default {
  en: {
    "passkeys.row.title": "Sign in with a passkey",
    "passkeys.row.purpose":
      "Signs you in with a fingerprint, a face or the device's PIN instead of the management key.",
    "passkeys.row.full":
      "The server keeps at most {max, number} passkeys. Delete one before you add another.",
    "passkeys.row.added": "Added {when}",
    "passkeys.row.elsewhere": "Made for {host}; it does not work here.",
    "passkeys.list.what": "the passkeys",
    "passkeys.off.address":
      "Passkeys work only when this page is open at the passkey address, which needs HTTPS and a host name, not an IP address. It is open at {origin} now.",
    "passkeys.off.proxy":
      "This page is open at the passkey address, but the server does not see that. List the reverse proxy under Trusted proxies in Network.",
    "passkeys.off.browser": "This browser cannot use passkeys.",
    "passkeys.off.fill": "Use this address",
    "passkeys.add.button": "Add a passkey",
    "passkeys.add.submit": "Add",
    "passkeys.add.name": "Name",
    "passkeys.add.nameLength": "Enter a name of 1 to {max, number} characters.",
    "passkeys.add.nameHoldsKey": "The name cannot contain the management key.",
    "passkeys.add.guess": "{browser} on {system}",
    "passkeys.add.done": "Passkey {name} added.",
    "passkeys.delete.button": "Delete",
    "passkeys.delete.of": "Delete {name}",
    "passkeys.delete.title": "Delete passkey {name}?",
    "passkeys.delete.description":
      "It can no longer sign in, and every browser is signed out, including this one.",
    "passkeys.delete.unsaved": "The unsaved changes in Settings are dropped.",
    "passkeys.delete.done": "Passkey deleted, so every browser was signed out. Sign in again.",
    "passkeys.delete.unconfirmed":
      "Every browser was signed out, but the server could not confirm that the passkey is deleted. Sign in with the management key and check the list.",
    "passkeys.error.exists": "This device already has a passkey for this address.",
    "passkeys.error.limit": "The server has reached its passkey limit. Delete one first.",
    "passkeys.error.refused":
      "The server did not accept the new passkey, or it took longer than 5 minutes. Try again.",
    "passkeys.error.disabled": "Passkeys are turned off on this server.",
    "passkeys.error.busy": "Too many passkey requests. Try again in {time}.",
    "passkeys.error.sensitive": "The name holds a secret or card number. Enter another one.",
    "passkeys.error.unconfirmed":
      "The server could not confirm the passkey, which may still appear later. Check the list before you add it again.",
    "passkeys.error.address": "The browser refuses passkeys at this address.",
    "passkeys.error.browser":
      "The browser or the password manager did not make the passkey ({detail}). Try again.",
  },
};
