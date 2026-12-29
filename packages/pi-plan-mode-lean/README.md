# @ssk_dev/pi-plan-mode-lean

<!-- token-benchmark:summary:start -->
<p align="center"><img src="assets/chart.svg" alt="Always-on context: 480 tokens upstream, 227 Lean, 52.7% less" width="800"></p>
<!-- token-benchmark:summary:end -->
> More lean extensions in the [my-lean-pi-setup monorepo](https://github.com/loxoron218/my-lean-pi-setup)

[简体中文](./README_zh-CN.md)

A lightweight Pi wrapper for [`@narumitw/pi-plan-mode`](https://github.com/narumiruna/pi-plan-mode). It preserves the complete Plan-mode engine while drastically reducing startup token overhead: upstream's two tools (`plan_mode_question`, `plan_mode_complete`) are merged into a single `plan` tool with `op` `question` | `complete` | `help`.

## Context Footprint Benchmark

<!-- token-benchmark:benchmark:start -->
With only this extension enabled, what the model reads on every turn:

| Variant | Breakdown | Total |
| --- | --- | ---: |
| Lean `pi-plan-mode-lean@0.59.4-lean.1` | `plan` (227) | **227** |
| Upstream `@narumitw/pi-plan-mode@0.59.4` | `plan_mode_question` (343) + `plan_mode_complete` (137) | **480** |

<sub>Method: Pi 1.4.0, each variant measured in its own temporary process with an empty working directory and configuration. Package tools, package-provided skill descriptions and `before_agent_start` additions are counted; built-in tools, unrelated skills, context files, session history, user messages, other extensions, runtime UI and slash commands are not. Tokens are estimated as `ceil(characters / 4)`, not billed tokens.</sub>
<!-- token-benchmark:benchmark:end -->

## Core Features

* Same Plan-mode engine: The upstream extension runs untouched behind the facade — `/plan` command, menus, UI flows, validation, and completion rendering are unchanged.
* One tool instead of two: `op: question` asks 1–3 structured questions, `op: complete` submits the decision-ready plan alone as the final action. The `op` is inferred from the payload when unambiguous.
* Full schemas on demand: `op: help` returns both complete upstream descriptions and parameter schemas.
* Stable tool list: Upstream tools are never registered and the active tool set is never changed, so prompt caching stays intact.
* Isolated questionnaire editor: Plan-mode questions use Pi's built-in editor instead of a main-prompt editor extension, and questionnaire failures are returned as tool errors rather than reported as user cancellation.

## Installation

```bash
pi install npm:pi-plan-mode-lean
```

Do not load this alongside another `pi-plan-mode` wrapper to avoid registering duplicate tools.

## Usage

The model interacts with a single tool:

```text
plan
```

Ask structured questions with `op: question` plus the `questions` array, or submit the decision-ready plan with `op: complete` plus `plan` (Markdown; omit in managed-draft workflows where `plan_mode_complete({})` snapshots the draft) — alone as the final action, exactly as the upstream tools require. Both ops only apply while the Plan contract says `/plan` mode is active.

## Versions

- Lean wrapper: `0.62.0`
- Upstream dependency is pinned to `@narumitw/pi-plan-mode@0.62.0`.

## Development

```bash
npm install
npm run check
```

## License

MIT. This project wraps the MIT-licensed [`@narumitw/pi-plan-mode`](https://github.com/narumiruna/pi-plan-mode).
