export default {
  en: {
    "keys.page.title": "Client keys",
    "keys.page.what": "client keys",
    "keys.page.add": "Add key",
    "keys.page.usageRead": "client key usage",

    "keys.table.key": "Key",
    "keys.table.state": "Status",
    "keys.table.limit": "Token limit",
    "keys.table.expiry": "Expires",
    "keys.table.actions": "Actions",
    "keys.row.copy": "Copy",
    "keys.row.copyKey": "Copy {key}",
    "keys.row.copied": "Copied.",
    "keys.row.copyFailed": "Could not copy the key.",
    "keys.row.menu": "Actions for {key}",
    "keys.row.show": "Show",
    "keys.row.hide": "Hide",
    "keys.row.enable": "Use {key}",
    "keys.row.edit": "Edit",
    "keys.row.revoke": "Revoke",

    "keys.state.ready": "Usable",
    "keys.state.off": "Off",
    "keys.state.expired": "Expired",
    "keys.state.full": "Limit reached",

    "keys.limit.none": "No limit",
    "keys.limit.of": "Token limit of {key}",
    "keys.limit.used": "{used} of {limit} tokens",
    "keys.limit.percent": "{used}%",

    "keys.reset.on": "Starts anew on {date}",

    "keys.expiry.never": "Never",
    "keys.expiry.today": "Today",
    "keys.expiry.in": "in {days, plural, one {# day} other {# days}}",
    "keys.expiry.date": "On a date",

    "keys.limits.title": "Limits (optional)",
    "keys.limits.tokens": "Token limit",
    "keys.limits.unit": "tokens",
    "keys.limits.reset": "Resets",
    "keys.limits.expiry": "Expires",
    "keys.limits.date": "Expiry date",
    "keys.limits.dateRequired": "Choose a date.",

    "keys.period.never": "Never",
    "keys.period.day": "Daily",
    "keys.period.week": "Weekly",
    "keys.period.month": "Monthly",

    "keys.toggle.on": "Key switched on.",
    "keys.toggle.off": "Key switched off.",

    "keys.empty.title": "No client key yet",
    "keys.empty.description": "Tools use this key to connect to cooker.",

    "keys.search.field": "Search client keys",
    "keys.search.noMatch": "No keys match",
    "keys.search.clear": "Clear search",

    "keys.add.name": "Name",
    "keys.add.field": "Key",
    "keys.add.regenerate": "Generate again",
    "keys.add.required": "Enter a key.",
    "keys.add.duplicate": "This key is already in the list.",
    "keys.name.holdsKey": "A name cannot contain a key.",
    "keys.add.submit": "Add and copy",
    "keys.add.copied": "Key added and copied.",
    "keys.add.copyFailed": "Key added, but it could not be copied.",

    "keys.edit.title": "Edit {key}",
    "keys.edit.submit": "Save",
    "keys.edit.saved": "Saved.",

    "keys.revoke.title": "Revoke {key}?",
    "keys.revoke.description": "Tools using this key can no longer connect, effective immediately.",
    "keys.revoke.action": "Revoke",
    "keys.revoke.turnOff": "Turn off",
    "keys.revoke.last":
      "This is the only key: revoking it lets anyone who can reach the server use it, while turning it off refuses everyone.",
    "keys.revoke.lastOff":
      "This is the only key: revoking it lets anyone who can reach the server use it.",
    "keys.revoke.revoked": "Key revoked.",
  },
};
