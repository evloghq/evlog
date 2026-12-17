---
"@evlog/cli": minor
---

CLI commands now report their state to the terminal tab with the Program Status Protocol (OSC 7501): `evlog map` its score, `evlog init` a question waiting on you, `evlog logs --follow` the failed events it has seen, `evlog logs --ask` its progress, and any command that fails its error. A terminal that does not read the sequences ignores them. Nothing is written when stderr is not a terminal, under `CI` or `TERM=dumb`, or with `--json` or `--format json`.

When the terminal sets `OSC7577_TOKEN`, `evlog logs --follow` also reports the command that restarts it (OSC 7577), so a terminal that resumes programs brings the follow back after a restart. Ctrl-C or a failed follow clears it.

The CLI now needs evlog 2.41.0 or later, which exports the status encoder from `evlog/toolkit`.

New `evlog rex setup` adds four evlog actions to the Rex command palette (recent errors, follow, ask, map) and the rule that lets Rex resume `evlog logs --follow`. New `evlog rex panes` opens one `evlog logs --follow` pane per app below the current Rex terminal. See [Terminal status](https://www.evlog.dev/cli/terminal).
