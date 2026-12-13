<div align="center">

# agent-report-card

**Grade your coding agents on your own work, not on benchmarks.**

[![npm](https://img.shields.io/npm/v/agent-report-card?color=2B4BFF&label=npm)](https://www.npmjs.com/package/agent-report-card)
[![CI](https://github.com/prashantagarwal/agent-report-card/actions/workflows/ci.yml/badge.svg)](https://github.com/prashantagarwal/agent-report-card/actions/workflows/ci.yml)
[![Node](https://img.shields.io/badge/node-%3E%3D18-2B4BFF)](package.json)
[![Zero dependencies](https://img.shields.io/badge/dependencies-0-2B4BFF)](package.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-2B4BFF)](LICENSE)

<img src="docs/card.png" alt="A report card grading Claude Code A, Codex C and Cursor B on six subjects" width="820">

```sh
npx agent-report-card
```

Reads the logs Claude Code, Codex and Cursor already keep on your machine. Nothing is uploaded.

[See a sample report](https://prashantagarwal.github.io/agent-report-card/sample-report.html) · [How grading works](#what-gets-graded) · [Install](#install)

</div>

## What you get

- **A shareable card** (1200x675, sized for X and LinkedIn) with an overall grade per agent, a nickname, the teacher's comment and the one tip that would lift your weakest grade.
- **A full report page**: grades subject by subject, tips to raise each one using your own numbers, the hours you code, your busiest day, tokens by model and a caption ready to post.
- **A terminal summary** if you never open the browser.

<img src="docs/terminal.svg" alt="Terminal output: a table of grades for Claude Code, Codex and Cursor, their nicknames, and three tips" width="820">

## Install

No install needed:

```sh
npx agent-report-card            # every agent that has logs on this machine
npx agent-report-card --harness claude-code   # just Claude Code
npx agent-report-card --name Alex --theme grape
```

Other ways to run it:

| Where | How |
|---|---|
| npm (global) | `npm i -g agent-report-card`, then `agent-report-card` |
| pnpm / Bun | `pnpm dlx agent-report-card` · `bunx agent-report-card` |
| Homebrew | `brew install prashantagarwal/tap/agent-report-card` |
| Straight from GitHub | `npx github:prashantagarwal/agent-report-card` |
| Inside Claude Code | `/plugin marketplace add prashantagarwal/agent-report-card`, then `/plugin install agent-report-card@agent-report-card` and run `/report-card` |

Needs Node 18 or newer. Reading Cursor's history needs Node 22.13 or newer.

## What gets graded

A **task** is one thing you asked for. A task is a **miss** when your next message corrects the agent ("no", "that broke the build", "revert that"), when you stop it midway, or when you turn down one of its steps.

| Subject | What it measures | Full marks at | Lowest score at |
|---|---|---|---|
| Gets it right the first time | tasks that weren't a miss | 90% | 50% |
| Takes feedback well | after a correction, the next task went fine | 92% | 55% |
| Tool calls that work | commands and edits that didn't error | 98% | 80% |
| Rarely needs stopping | tasks you didn't interrupt | 98% | 75% |
| Rarely needs a no | steps you didn't turn down | 99.5% | 92% |
| Works on its own | tool calls per ask | 10 | 1.5 |

Grades in between scale evenly. A grade from a small sample gets an asterisk, and with fewer than three graded subjects the overall grade reads "Incomplete" instead of guessing. A subject with too little data, or one a harness's logs can't show (Codex doesn't log a turned-down step; Cursor doesn't log you stopping a reply), shows a dash instead of a made-up grade.

Each agent also gets a nickname that sums up its grades ("Star Pupil", "Fast Hands, Shaky Aim", "Waits for Orders"), and a teacher's comment.

### How to raise the grades

Every grade below A- comes with a tip aimed at that grade, using your own numbers and the right rules file for the harness (`CLAUDE.md`, `AGENTS.md` or `.cursor/rules`). The weakest one goes on the card; the page lists the top two per agent. For example:

- **Tool calls that work:** list your exact install, build, test and lint commands in CLAUDE.md so it stops guessing.
- **Rarely needs stopping:** ask for a three-line plan first (plan mode in Claude Code) and redirect then.
- **Rarely needs a no:** pre-approve the commands you always allow, and write what is off-limits into the rules file.
- **Works on its own:** give it the whole goal plus a way to check its work, like a test or a script.

If you use two or more harnesses, the card compares them side by side. If you use one, it compares your main models instead (say Opus against Sonnet).

## Themes

`--theme cobalt` (default), `grape`, `cream`, `pop`, `dark` or `paper`. The report page follows the same colours.

| cobalt | grape | cream |
|---|---|---|
| <img src="docs/themes/cobalt.png" width="280"> | <img src="docs/themes/grape.png" width="280"> | <img src="docs/themes/cream.png" width="280"> |
| **pop** | **dark** | **paper** |
| <img src="docs/themes/pop.png" width="280"> | <img src="docs/themes/dark.png" width="280"> | <img src="docs/themes/paper.png" width="280"> |

## Private by design

- Runs entirely on your machine. No network calls, no telemetry, no account, no API key, no dependencies.
- Log files are only read, never changed. Cursor's database is copied to a temp file first and deleted after.
- The card and page show grades and totals only: never your prompts, file paths or project names. The test suite checks this on every change.
- The report page has a Content Security Policy that blocks every network request.

## Options

```
--harness <ids>   Only grade these: claude-code, codex, cursor (comma list; --only works too).
                  Default: every harness that has logs on this machine.
--year <yyyy>     Year to grade (default: this year)
--all             Grade all history
--name <name>     Put your name on the card
--theme <name>    cobalt (default), grape, cream, pop, dark or paper
--claude-dir <p>  Claude Code projects folder (default ~/.claude/projects)
--codex-dir <p>   Codex sessions folder (default ~/.codex/sessions)
--cursor-db <p>   Cursor state.vscdb (experimental)
--out <dir>       Output folder (default ./agent-report-card)
--png             Also save card.png using your installed Chrome, Edge or Chromium
--json            Print the numbers as JSON
--no-open         Don't open the page
--demo            Preview with made-up logs
-v, --version     Print the version
```

## FAQ

**It only found a few sessions.** Claude Code deletes transcripts older than 30 days by default, and sessions run in the cloud or on the web leave no logs on your machine. To keep a full year, add this to `~/.claude/settings.json`:

```json
{ "cleanupPeriodDays": 400 }
```

**macOS says `uv_cwd` or "operation not permitted".** Your terminal isn't allowed into that folder (often Downloads or Desktop). Run `cd ~` first, or give your terminal access in System Settings > Privacy & Security > Files and Folders. If the tool itself can't write there, it saves the report to `~/agent-report-card` and tells you.

**Is a grade from my logs fair?** It's a mirror of how the work went for you, not a benchmark. Corrections are spotted from your next message, so a terse "no" counts and a polite "could you also" doesn't. Read the subject-by-subject page before you post a hot take.

## Where it looks

| Harness | Where | Status |
|---|---|---|
| Claude Code | `~/.claude/projects/**/*.jsonl` (or `$CLAUDE_CONFIG_DIR`) | supported |
| Codex CLI | `~/.codex/sessions/**/rollout-*.jsonl` (or `$CODEX_HOME`) | supported |
| Cursor | `state.vscdb` in Cursor's `globalStorage` folder | experimental, needs Node 22.13+ |

## Adding a harness

Each harness is one file in `src/adapters/` that turns its logs into the same small shape: a list of sessions, each with ordered events (`prompt`, `reply`, `interrupt`, `tool` with `error`/`rejected`/`file`) and token counts per model. Grading and the card never read raw logs, so a new adapter is all you need. Good next ones:

- **Gemini CLI:** `~/.gemini/tmp/<project-hash>/chats/*.json`
- **OpenCode:** `~/.local/share/opencode/storage/` (session, message and part JSON files)
- **Aider:** `.aider.chat.history.md` in each repo (no timestamps per turn; best effort)
- **GitHub Copilot in VS Code:** `workspaceStorage/*/chatSessions/*.json`

These paths come from each tool's docs and community write-ups and change between versions; please test against your own logs.

## Contributing

Bug reports, new harness adapters and theme ideas are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). Run `npm test` before opening a pull request.

## Not affiliated

This is an independent open-source project. It is not made or endorsed by Anthropic, OpenAI or Anysphere. Claude Code, Codex and Cursor are their owners' trademarks.

## License

[MIT](LICENSE)
