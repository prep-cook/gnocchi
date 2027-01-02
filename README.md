<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
  <img src="docs/logo.svg" alt="gnocchi" height="88">
</picture>

**The dashboard of [cooker](https://github.com/prep-cook/cooker): accounts, keys, models and usage in the browser.**

**[Live demo](https://prep-cook.github.io/gnocchi/demo/)** / **[cooker](https://github.com/prep-cook/cooker)** / **[Releases](https://github.com/prep-cook/gnocchi/releases)** / **[Development](docs/DEVELOPMENT.md)**

English / [繁體中文](README.zh-TW.md) / [简体中文](README.zh-CN.md)

[With cooker](#with-cooker) / [Features](#features) / [Try the demo](#try-the-demo) / [Use it](#use-it) / [Develop](#develop)

</div>

> **Ready to use, still alpha.** Only alpha versions are published. Pages and behaviour can change between them.

![Overview page with a card per provider and a list of accounts that need handling](docs/img/overview.webp)

## With cooker

[cooker](https://github.com/prep-cook/cooker) is an AI gateway: coding tools send it requests, and it sends each one to an account or API key that can serve the model. gnocchi is the part you see. It reads and changes cooker through the management API under `/admin/v0`, and every cooker image includes it.

## Features

### Accounts

- See accounts and API keys together, grouped by provider, with their state, the quota left and their requests. Filter them by provider, type and state.
- Sign in to an account in three steps, or add an API key, at an address of your own if needed, and test it before saving.
- Select several accounts and API keys to switch them on or off or delete them together; accounts can also have their quota checked, their token renewed or their file downloaded.
- See which models an account serves, and test it with one real request.
- See the plan and every limit of a Claude, Codex, Antigravity or xAI account, and open Google's page where an account must be verified.
- See the usage resets of a Claude or Codex account and use one; see a Codex account's credits, and choose whether they are used after the limit.
- Give an account its own note, priority, weight, retries, proxy, model prefix, request headers and excluded models.
- Find what needs a person on one page, with the provider's reply and the action that fixes it.

![Accounts and API keys grouped by provider, with state, quota left and requests](docs/img/accounts.webp)

![Details of a Codex account with its limits, credits and usage resets](docs/img/account.webp)

### Clients and models

- Add, name and limit client keys (tokens or US dollars, expiry, models, requests at once and per minute), switch them off and on, and copy ready settings for a coding tool, with a model that fits it.
- Whoever holds a client key can check its remaining quota and expiry from the sign-in page, without the management key.
- Name a model with an alias, exclude a model, or change request fields with rules.
- See what each model costs, set a price of your own for a model or a name pattern, and give an API key a multiplier.

![Models grouped by whether they can be used](docs/img/models.webp)

### Usage and logs

- Compare requests and failures over time and by provider.
- See what the usage would cost at your own prices and the price list, per day and by provider, client key or model.
- Follow live requests, see why one failed, and read the application and error logs.

![Usage page with a chart of requests and failures](docs/img/usage.webp)

### Settings, languages and phones

- Go to a page, setting, model or account from one search (Ctrl/Cmd+K).
- Search all settings, and review the changes before saving them.
- Sign in with a passkey in place of the management key.
- Undo a saved alias, exclusion, payload rule or setting from its notice.
- Export the configuration without its secrets, and import such a file.
- Use a light or dark theme, on a computer or a phone.

![Accounts, usage and settings on a phone](docs/img/phone.webp)

## Try the demo

The [demo](https://prep-cook.github.io/gnocchi/demo/) runs in your browser with made-up data and sends nothing to a server. After signing out, sign in again with the key `mock`.

## Use it

There is nothing to install beside cooker. [Install cooker](https://github.com/prep-cook/cooker#install), open `http://127.0.0.1:8317/management.html` and sign in with the management key, which is the value of `CK_MANAGEMENT_PASSWORD`. cooker's [getting started guide](https://github.com/prep-cook/cooker/blob/master/docs/GETTING-STARTED.md) goes on from there.

## Develop

Use Node 24. The mock server replaces cooker:

```sh
npm ci
node tools/mock/server.mjs --port 8317 --scenario cases --key mock
npm run dev        # in a second terminal
```

Open `http://localhost:5173` and sign in with the key `mock`. [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) covers a real server, the commands, releases and the server contract. Each pull request gets its own demo page.

## License

GNU AGPL 3.0 or later, see [LICENSE](LICENSE). [NOTICE](NOTICE) and [LICENSE-MIT](LICENSE-MIT) cover the MIT-licensed code gnocchi derives from.
