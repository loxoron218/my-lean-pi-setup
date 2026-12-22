# Maintenance — pi-permission-system-lean

Upstream: [`@gotgenes/pi-permission-system`](https://github.com/gotgenes/pi-packages/tree/main/packages/pi-permission-system) by [Chris Lasher](https://github.com/gotgenes) (MIT).
Pinned upstream dependency: `54.1.0` (via `npm view` 2026-12-20). Since 46.0.0, 47–54.0 tightened rule origins, wrapper/floor/session precedence, and agent-frontmatter validation (including fail-closed malformed/unclosed YAML); 54.1.0 added `/permission-system:unrestricted` plus the `--unrestricted` flag. No tool-surface change.

## What this facade does

Upstream registers three slash commands and **zero tools**, so there is no tool
schema to trim — same situation as `pi-usage-lean`. The only static
model-facing text is the command descriptions, which the Proxy in `index.ts`
swaps at `registerCommand` time. Names, handlers, event subscriptions, and the
permission-enforcement engine run the original upstream code untouched.

| Command | Upstream (54.1.0) | Lean |
| --- | --- | --- |
| `/permission-system` | Configure pi-permission-system logging, the permission dialog, and this session's auto-approve (94) | Permission-system logging, dialog, and auto-approve (51) |
| `/permission-system:auto-approve` | Auto-approve asks every authorizer link defers, for this session only (69) | Auto-approve deferred asks for this session (43) |
| `/permission-system:unrestricted` | Allow every tool call, denies included, while still logging each one (68) | Allow every tool call, including denies, with logging (53) |

Saves 84 chars ≈ 21 tokens (`ceil(chars/4)`), ~36% of this package's tiny
model-facing surface.

## Upstream internals depended on

- Command names `permission-system`, `permission-system:auto-approve`, and `permission-system:unrestricted`, plus the `registerCommand` signature.
- Entry `./src/index.ts` default export reached **by file path**, not package
  subpath: the upstream exports map only exposes `"."` (the cross-extension
  service surface), so `@gotgenes/pi-permission-system/src/index.ts` throws
  `ERR_PACKAGE_PATH_NOT_EXPORTED`. `resolveUpstreamEntry()` in `index.ts`
  picks the path per installer layout: pi installs extensions flat (upstream
  alongside as `../@gotgenes/...`), while a local `npm install` nests it
  under `./node_modules`. A single relative import cannot cover both, so the
  entry is loaded via dynamic `import()` with top-level await (pinned by the
  `upstream entry resolution` test).
- `tsconfig.json` `paths` for `#src/*` mirrors the upstream tsconfig (upstream
  `tsc` resolves those via `paths`, not via `package.json` `imports`).
- Upstream registers **zero tools**: tests assert `registerTool` is never
  called and activation never calls `setActiveTools` (per-turn tool hiding
  happens inside the `before_agent_start` handler — narrowing is the feature,
  so the facade must keep passing it through). The `--auto-approve` and
  `--unrestricted` flags (`pi.registerFlag`) pass through untouched: they are
  CLI surface, not startup descriptions, so there is nothing to trim.
- `pi.events` is passed by reference so the `@gotgenes/pi-subagents` child
  lifecycle subscriptions (`session-created`/`bound`/`disposed`) work.
- Tests pin the upstream description string, so any upstream rewording fails
  loudly here instead of silently changing the trim.

Out of scope: trimming the `/permission-system` argument-completion labels
(shown on demand, not at startup) and the dynamic per-turn enforcement output
(the hiding itself saves tokens and is the point of the extension).

## Upgrading the upstream pin

1. `npm view @gotgenes/pi-permission-system version` and set the exact version
   in `package.json` (`dependencies`) and this file.
2. `npm install` in this directory, then `npm run check`.
3. If a test fails: a new/renamed command means updating `LEAN_DESCRIPTIONS`
   and the token table above; a new `registerTool` upstream means growing
   tool-capture here (see `pi-plan-mode-lean`) instead of publishing the tool.
4. If upstream ever ships compiled `dist` JS, prefer importing that over
   `./node_modules/.../src/index.ts`.
