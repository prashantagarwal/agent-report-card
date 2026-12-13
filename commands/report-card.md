---
description: Grade your coding agents from your local logs and make a shareable report card
argument-hint: "[--harness claude-code] [--theme grape] [--year 2026]"
allowed-tools: Bash(node:*), Bash(npx:*)
---

Run agent-report-card on this machine's agent logs and report the result.

Run this command with the Bash tool, passing along any arguments the user gave (`$ARGUMENTS`):

```sh
node "${CLAUDE_PLUGIN_ROOT}/bin/cli.js" --no-open $ARGUMENTS
```

If that fails because the plugin folder isn't available, run `npx -y agent-report-card --no-open $ARGUMENTS` instead.

Then tell the user, in a few lines:
- each agent's overall grade and nickname,
- the top tip to raise the lowest grade,
- the path of the report page (`index.html`) and the card (`card.svg`) so they can open and share them.

Don't paste or summarise the contents of their logs. The tool only reads logs on this machine and sends nothing anywhere.
