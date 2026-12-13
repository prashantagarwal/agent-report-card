# Contributing

Thanks for helping. The project is small on purpose: plain Node, no dependencies, everything local.

## Set up

```sh
git clone https://github.com/prashantagarwal/agent-report-card
cd agent-report-card
npm test
node bin/cli.js --demo        # made-up logs, opens the report
node bin/cli.js --no-open     # your own logs
```

Node 18 or newer. The Cursor test needs Node 22.13+ (it skips itself on older Node).

## Ground rules

- **No dependencies.** If you need one, open an issue first.
- **Nothing leaves the machine.** No network calls, no telemetry. The card and page must never show prompts, file paths or project names. `test/arc.test.js` checks this; keep it passing.
- **Read-only.** Adapters never write to an agent's log folders.
- Run `npm test` before opening a pull request, and add a test for new behaviour.

## Adding a harness

1. Add `src/adapters/<name>.js` that returns sessions in the shape documented at the top of `src/adapters/index.js`.
2. Register it in `src/adapters/index.js` with its aliases.
3. Add a small fixture and a test in `test/arc.test.js`.
4. Add the rules-file wording for tips in `src/tips.js` (`HARNESS_EXTRA`).
5. Add a row to the "Where it looks" table in the README.

## Themes

Palettes live in `PALETTES` in `src/card.js`. Run `node scripts/make-docs.mjs` to regenerate the images in `docs/` (needs Python with `cairosvg` for the PNGs).

## Releasing (maintainers)

1. Update `CHANGELOG.md` and the version in `package.json`.
2. Commit, then `git tag vX.Y.Z && git push --tags`.
3. The release workflow runs the tests, publishes to npm (when the `NPM_TOKEN` secret is set) and creates the GitHub release.
