# pi-system-prompt-lean

Prompt patch for [Pi](https://github.com/badlogic/pi-mono) core: removes the two `ls`/`grep`/`find` mentions from the initial system prompt, so the model stops reaching for native file tools that the lean setup excludes — and adds a one-line `read`-usage guardrail right after the file-ops rule, since without `ls` the model may misuse `read` for listing.

Pi 1.7.0 hardcodes both phrases with no opt-out:

- tools section: `- bash: Execute bash commands (ls, grep, find, etc.)`
- rules section: `- Use bash for file operations like ls, rg, find` (emitted exactly when `bash` is enabled without the `grep`/`find`/`ls` tools — i.e. `--exclude-tools grep,find,ls`)

The extension rewrites both on every `before_agent_start`: the bash snippet in the stored prompt options (transcript sections rebuild clean) plus a full-prompt return for the auto-generated rules bullet (projected onto the request; transcript sections keep evolving normally). It then adds three guardrail lines after the file-ops rule: pipe-free directory listing (`rg`/`fd`, no `*`/`|`) and `ls` before reading guessed paths (EISDIR/ENOENT prevention), plus a structured-ask trigger — a blocking user decision goes through `ask_user_question` (normal mode) or `plan op=question` (`/plan` active), never a plain-text closing question, exploring the repo first when it can answer. No tools, commands, or skills.

## Install

List it **after** all prompt-contributing extensions — a later full-prompt return would clobber this override:

```json
{ "source": "npm:pi-system-prompt-lean@1.5.2" }
```

## Savings

Hand-counted (`ceil(chars / 4)`): ` (ls, grep, find, etc.)` is 23 chars (~6 tokens), ` like ls, rg, find` is 18 chars (~5 tokens) — about **11 tokens saved on every request**, permanently — minus three guardrail lines (~308 chars, ~77 tokens), for a net cost of about **66 tokens per request**. No origin suffix on the line: pi auto-attributes only structured tool contributions, which a full-prompt override bypasses — and such markers are prompt text anyway, so they would save no tokens. Registers no tools, so the tool benchmark does not apply.

## Tracking upstream

See [MAINTENANCE.md](./MAINTENANCE.md). Targets `pi-coding-agent` 1.7.0 (devDependency pin).

## License

MIT. Upstream prompt strings © Mario Zechner / Earendil Works; see [LICENSE](./LICENSE).
