# Changelog

All notable changes are listed here. This project follows [Semantic Versioning](https://semver.org).

## [0.1.0] - 2026-12-13

First public release.

### Added
- Grades for Claude Code, Codex and Cursor (experimental) from the logs they keep on your machine.
- Six subjects: first-try success, taking feedback, tool errors, interruptions, trust and autonomy, plus an overall grade per agent.
- Nicknames, the teacher's comment and tips to raise each grade, worded for each harness's own rules file.
- A 1200x675 shareable card in six themes: cobalt (default), grape, cream, pop, dark and paper.
- A full report page with the card, a ready caption, subject-by-subject bars, coding hours, tokens by model and your most edited file.
- `--harness` to grade one agent, `--year`, `--all`, `--name`, `--theme`, `--png`, `--json` and `--demo`.
- Falls back to `~/agent-report-card` with a hint when the current folder can't be read or written (macOS privacy prompts).
- A Claude Code plugin with a `/report-card` command.
