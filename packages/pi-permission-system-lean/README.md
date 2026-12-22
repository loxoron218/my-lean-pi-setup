# pi-permission-system-lean

Based on [`@gotgenes/pi-permission-system`](https://github.com/gotgenes/pi-packages/tree/main/packages/pi-permission-system) by [Chris Lasher](https://github.com/gotgenes), MIT-licensed (see LICENSE). Upstream is pinned to `57.0.0`.

A description-only lean wrapper: upstream registers four slash commands and **zero tools**, so there are no tool schemas to trim. This package re-registers the same commands with shorter descriptions; the names, handlers, events, and the whole permission-enforcement engine (per-turn tool hiding, allow/ask/deny gates, subagent forwarding) run the original upstream code untouched.

## Token numbers

Model-facing startup text is just the four command descriptions (no tools, no parameter schemas, no system-prompt additions). Tokens estimated as `ceil(characters / 4)`:

| Command | Upstream | Lean |
| --- | --- | --- |
| `/permission-system:settings` | [show\|path\|reset\|help] — configure logging, the permission dialog, and this session's auto-approve (98) | Permission-system logging, dialog, and auto-approve (51) |
| `/permission-system:auto-approve` | on\|off [own\|forwarded\|agent <name>] \| status \| help — auto-approve asks every authorizer link defers, for this session only (123) | Auto-approve deferred asks for this session (43) |
| `/permission-system:rules` | [search] — every rule in effect for this session, in evaluation order, filtered as you type (91) | Every rule in effect, filtered as you type (42) |
| `/permission-system:unrestricted` | Allow every tool call, denies included, while still logging each one (68) | Allow every tool call, including denies, with logging (53) |
| **Total** | **380 chars → 95 tokens** | **189 chars → 48 tokens** |

Saves **47 tokens (49.5% fewer)**. Absolute saving is small because upstream's only model-facing surface is four descriptions — see MAINTENANCE.md. The real token win of this extension is dynamic: fully-denied tools stay hidden from the model every turn.

## Installation

```bash
pi install npm:pi-permission-system-lean
```

Do not load this alongside upstream `@gotgenes/pi-permission-system`; both register the same command names.

## Usage

Same commands as upstream: `/permission-system:settings` (configure logging, dialog, and session auto-approve, or `show`/`path`/`reset`/`help`), `/permission-system:auto-approve` (`on`/`off [own|forwarded|agent <name>] | status | help`), `/permission-system:rules` (`[search]`), and `/permission-system:unrestricted` (`on|off [own|spawned|both] | status | help`; also available as `--unrestricted`). Behavior is identical — only the descriptions are shorter.

## Versions

- Lean wrapper: `57.0.0`
- Upstream dependency is pinned to `@gotgenes/pi-permission-system@57.0.0`.

## Development

```bash
npm install
npm run check
```

## License

MIT. This project wraps the MIT-licensed [`@gotgenes/pi-permission-system`](https://github.com/gotgenes/pi-packages/tree/main/packages/pi-permission-system) by Chris Lasher.
