export default {
  en: {
    "keys.page.title": "Client keys",
    "keys.page.what": "client keys",
    "keys.page.add": "Add key",
    "keys.page.usageRead": "client key usage",

    "keys.table.key": "Key",
    "keys.table.state": "Status",
    "keys.table.limit": "Usage limit",
    "keys.table.expiry": "Expires",
    "keys.row.copy": "Copy",
    "keys.row.copied": "Copied.",
    "keys.row.copyFailed": "Could not copy the key.",
    "keys.row.copyOf": "Copy the key of {key}",
    "keys.row.copyHint": "Click to copy",
    "keys.row.menu": "Actions for {key}",
    "keys.row.show": "Show",
    "keys.row.hide": "Hide",
    "keys.row.enable": "Enable {key}",
    "keys.row.edit": "Edit",
    "keys.row.revoke": "Revoke",

    "keys.state.ready": "Usable",
    "keys.state.off": "Off",
    "keys.state.expired": "Expired",
    "keys.state.full": "Limit reached",

    "keys.limit.none": "No limit",
    "keys.limit.of": "Usage limit of {key}",
    "keys.limit.used": "{used} of {limit} tokens",
    "keys.limit.spent": "{used} / {limit}",
    "keys.limit.percent": "{used}%",
    "keys.limit.models": "Allowed models: {models}",
    "keys.limit.concurrent":
      "Concurrency limit: {count, plural, one {# request} other {# requests}}",
    "keys.limit.perMinute": "Rate limit: {count, number} requests/min",

    "keys.reset.on": "Resets on {date}",
    "keys.reset.anew": "Saving restarts the count at 0.",

    "keys.expiry.never": "Never",
    "keys.expiry.today": "Today",
    "keys.expiry.in": "in {days, plural, one {# day} other {# days}}",
    "keys.expiry.date": "On a date",

    "keys.limits.title": "Limits (optional)",
    "keys.limits.countedBy": "Limit by",
    "keys.limits.byTokens": "Tokens",
    "keys.limits.byCost": "Cost",
    "keys.limits.amount": "Usage limit",
    "keys.limits.costHint":
      "Costs use the prices on the Models page and of API key groups; for signed-in accounts they are estimates. The key cannot use a model without a price.",
    "keys.limits.notNumber": "Enter a number.",
    "keys.limits.costInvalid":
      "Enter more than 0 and at most 1,000,000, with up to 6 decimal places.",
    "keys.limits.reset": "Resets",
    "keys.limits.expiry": "Expires",
    "keys.limits.date": "Expiry date",
    "keys.limits.dateRequired": "Choose a date.",
    "keys.limits.models": "Allowed models",
    "keys.limits.modelsHint":
      "Leave empty to allow every model. * stands for any text, for example claude-*.",
    "keys.limits.concurrent": "Concurrency limit",
    "keys.limits.concurrentUnit": "requests",
    "keys.limits.perMinute": "Rate limit",
    "keys.limits.perMinuteUnit": "requests/min",

    "keys.period.never": "Never",
    "keys.period.day": "Daily",
    "keys.period.week": "Weekly",
    "keys.period.month": "Monthly",

    "keys.toggle.on": "Key enabled.",
    "keys.toggle.off": "Key disabled.",

    "keys.empty.title": "No client keys",
    "keys.empty.description": "Tools use this key to connect to cooker.",

    "keys.search.field": "Search client keys",
    "keys.search.noMatch": "No keys match",
    "keys.search.clear": "Clear search",

    "keys.add.name": "Name",
    "keys.add.field": "Key",
    "keys.add.regenerate": "Regenerate",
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
