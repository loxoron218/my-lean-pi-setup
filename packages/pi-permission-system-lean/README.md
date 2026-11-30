# pi-permission-system-lean

Based on [`@gotgenes/pi-permission-system`](https://github.com/gotgenes/pi-packages/tree/main/packages/pi-permission-system) by [Chris Lasher](https://github.com/gotgenes), MIT-licensed (see LICENSE). Upstream is pinned to `46.0.0`.

A description-only lean wrapper: upstream registers two slash commands and **zero tools**, so there are no tool schemas to trim. This package re-registers the same commands with shorter descriptions; the names, handlers, events, and the whole permission-enforcement engine (per-turn tool hiding, allow/ask/deny gates, subagent forwarding) run the original upstream code untouched.

## Token numbers

Model-facing startup text is just the two command descriptions (no tools, no parameter schemas, no system-prompt additions). Tokens estimated as `ceil(characters / 4)`:

| Command | Upstream | Lean |
| --- | --- | --- |
| `/permission-system` | Configure pi-permission-system logging, the permission dialog, and this session's auto-approve (94) | Permission-system logging, dialog, and auto-approve (51) |
| `/permission-system:auto-approve` | Auto-approve asks every authorizer link defers, for this session only (69) | Auto-approve deferred asks for this session (43) |
| **Total** | **163 chars → 41 tokens** | **94 chars → 24 tokens** |

Saves **17 tokens (41.5% fewer)**. Absolute saving is small because upstream's only model-facing surface is two descriptions — see MAINTENANCE.md. The real token win of this extension is dynamic: fully-denied tools stay hidden from the model every turn.

## Installation

```bash
pi install npm:pi-permission-system-lean
```

Do not load this alongside upstream `@gotgenes/pi-permission-system`; both register the same command names.

## Usage

Same commands as upstream: `/permission-system` (configure logging, dialog, and session auto-approve, or `show`/`path`/`reset`/`help`) and `/permission-system:auto-approve` (`on`/`off`/`status`/`help`, session only). Behavior is identical — only the descriptions are shorter.

## Versions

- Lean wrapper: `46.0.0-lean.1` (`-lean.1`: wrapper-only fix, upstream still `46.0.0`)
- Upstream dependency is pinned to `@gotgenes/pi-permission-system@46.0.0`.

## Development

```bash
npm install
npm run check
```

## License

MIT. This project wraps the MIT-licensed [`@gotgenes/pi-permission-system`](https://github.com/gotgenes/pi-packages/tree/main/packages/pi-permission-system) by Chris Lasher.
