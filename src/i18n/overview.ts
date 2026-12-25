export default {
  en: {
    "overview.page.title": "Overview",
    "overview.page.connect": "Connect account",
    "overview.page.loading": "Loading…",

    "overview.read.accounts": "accounts",
    "overview.read.config": "the configuration",
    "overview.read.keyUsage": "provider key traffic",

    "overview.now.ready": "{ready, number} of {total, number} accounts can serve",
    "overview.now.none": "No account can serve",
    "overview.now.keys": "{ready, number} of {total, number} provider keys can serve",
    "overview.now.keysUnknown":
      "{total, plural, one {# provider key} other {# provider keys}}, state unknown",
    "overview.now.away":
      "{act, plural, one {# needs} other {# need}} you, {wait, plural, one {# comes back by itself} other {# come back by themselves}}, {off, number} disabled",
    "overview.now.calm": "No account needs you",
    "overview.now.showAll": "Show all {count, number}",

    "overview.notice.noKeys": "No client keys",
    "overview.notice.noKeysText": "Anyone who can reach this address can use the accounts",
    "overview.notice.keysFailing": "Provider keys failing",
    "overview.notice.keysFailingText":
      "At least half of the recent requests failed on {count, plural, one {# key} other {# keys}}",

    "overview.providers.heading": "Providers",
    "overview.providers.keys": "{provider} keys",
    "overview.providers.readyOf": "{ready, number} of {total, number}",
    "overview.providers.unknown": "{total, number}, state unknown",

    "overview.chart.heading": "Traffic",
    "overview.chart.window": "Last 200 minutes",
    "overview.chart.notReported": "This server does not report request history",
    "overview.chart.label": "Requests per 10 minutes",
    "overview.chart.requests": "Requests",
    "overview.chart.failed": "Failed",
    "overview.chart.none": "No requests in the last 200 minutes.",
    "overview.chart.summary":
      "{total, plural, one {# request} other {# requests}} in 200 minutes, {failed, number} failed. The busiest 10 minutes were {time}, with {peak, number}.",
    "overview.chart.total":
      "{total, plural, one {# request} other {# requests}} in 200 min, {share} failed",
    "overview.chart.usage": "Open Usage",
    "overview.chart.keysMissing": "Provider key traffic did not load and is not counted.",
    "overview.chart.keysStale": "Provider key traffic is not up to date.",
    "overview.chart.accountsMissing": "Account traffic did not load and is not counted.",

    "overview.start.heading": "Get started",
    "overview.start.key": "Create a client key",
    "overview.start.connect": "Connect an account",
    "overview.start.test": "Send a test request",
    "overview.start.progress": "{done, number} of {total, number} done",
    "overview.start.skip": "Skip",
    "overview.start.keyLine": "Tools use this key to reach the proxy.",
    "overview.start.connectLine": "Sign in to a provider, or add its API key.",
    "overview.start.testLine": "Send one request to check the whole path.",
    "overview.start.allSet": "All set.",
  },
};
