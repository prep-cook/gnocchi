# Contributing

gnocchi, the dashboard of cooker, accepts bug reports, fixes and new tests. Changes to the server or its API belong in [cooker](https://github.com/prep-cook/cooker).

## Before you start

Open an issue before starting a large change, so a maintainer can agree on the approach first.

## Building and testing

You need Node 24.

```sh
npm ci
npm run check
```

`npm run check` runs the type, lint, API, translation, style, unused-code, test, build, Astryx and bundle size gates. CI runs it, then `npm run package` twice and compares the two archives. A second CI job builds and runs the browser flows, `node scripts/flows-check.mjs`. A third runs the dashboard against the released cooker server, `node scripts/real-check.mjs`; [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) shows how to run it. [README.md](README.md) shows how to run the dashboard against the mock server.

Tests use the mock server or a disposable server with fake credentials. Do not point a test at a real provider, and do not use a real account or key.

## Pull requests

- Name the person who answers for the change. You may use AI to help write the description, but read and verify every line; you answer for it.
- Keep each pull request to one change, with a test that fails without it.
- Show screenshots for a visible change.
- Sign every commit; the commits are squashed when the pull request merges.
- Mark a deliberate simplification with a `ponytail:` comment that names its limit and how to lift it.
- CI must pass.
- Development happens on `master`.

## Commits and pull request titles

Pull requests are squash-merged, so the pull request title becomes the commit subject on the target branch and GitHub appends the number, as in `fix(ui): keep Overview tiles whole on a phone (#41)`. The description stays on the pull request; write the reason there.

- Write the title as `type(scope): subject`. Types: `feat`, `fix`, `refactor`, `test`, `style`, `chore`, `docs`, `deps`, `ci` and `release`. Scopes: `ui`, `ci`, `docs`, `deps`, `tools` and `release`.
- The subject is an English imperative phrase that starts in lower case, with no full stop. A first word such as `OAuth` keeps its case.
- The whole title fits in 72 characters.
- Commit subjects follow the same grammar. Each commit stands alone; squash fixups before pushing rather than pushing `fixup!` commits.

## Issues

Search existing issues first. State your cooker version (`cooker --version`) and browser. Remove keys, tokens and account files from logs, screenshots and configuration before posting. Report vulnerabilities through cooker's [private vulnerability reporting](https://github.com/prep-cook/cooker/security/advisories/new), never in a public issue.

By contributing, you agree that your work is released under the [GNU Affero General Public License, version 3 or later](LICENSE).
