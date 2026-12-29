# pi-deep-research-lean

<!-- token-benchmark:summary:start -->
<p align="center"><img src="assets/chart.svg" alt="Always-on context: 776 tokens upstream, 0 Lean, 100.0% less" width="800"></p>
<!-- token-benchmark:summary:end -->
> More lean extensions in the [my-lean-pi-setup monorepo](https://github.com/loxoron218/my-lean-pi-setup)

[简体中文](./README_zh-CN.md)

A lightweight Pi wrapper for [`pi-deep-research`](https://github.com/fank/pi-deep-research). It preserves the complete deep-research engine while drastically reducing startup token overhead: upstream's three tools (`web_search`, `web_extract`, `research_checkpoint`) are merged into a single `research` tool with `op` `search` | `extract` | `checkpoint` | `help`.

## Context Footprint Benchmark

<!-- token-benchmark:benchmark:start -->
With only this extension enabled, what the model reads on every turn:

| Variant | Breakdown | Total |
| --- | --- | ---: |
| Lean `pi-deep-research-lean@0.4.1` | nothing always-on | **0** |
| Upstream `pi-deep-research@0.4.1` | `web_search` (234) + `web_extract` (104) + `research_checkpoint` (438) | **776** |

<sub>Method: Pi 1.4.0, each variant measured in its own temporary process with an empty working directory and configuration. Package tools, package-provided skill descriptions and `before_agent_start` additions are counted; built-in tools, unrelated skills, context files, session history, user messages, other extensions, runtime UI and slash commands are not. Tokens are estimated as `ceil(characters / 4)`, not billed tokens.</sub>
<!-- token-benchmark:benchmark:end -->

## Core Features

* Same research engine: The upstream extension runs untouched behind the facade — provider chain (Tavily / Brave), extraction, and the CONTINUE/PROCEED checkpoint gate are unchanged.
* One tool instead of three: `op: search` finds sources, `op: extract` reads a page in full, `op: checkpoint` submits progress for a verdict. The `op` is inferred from the payload when unambiguous.
* Full schemas on demand: `op: help` returns all three complete upstream descriptions and parameter schemas.
* Rare options stay available: `search_depth` / domain filters (search) and `contradictions` / `gaps` (checkpoint) pass through as a JSON-string `options` field; common fields stay typed.
* One command entry point, no prompt template: `/research [quick|standard|deep|exhaustive] <topic>` is an extension command (not a Pi prompt template, so nothing appears in the loaded prompt-template listing). Its handler reveals the tool, waits for idle, and lets Pi core expand the hidden `/skill:pi-deep-research` command. Typing that hidden skill command directly also reveals the tool on input.
* Same workflow assets: the `pi-deep-research` skill (hidden from model invocation, still reachable via `/skill:pi-deep-research`), the `/research` extension command, and the report template ship with only tool-name references adapted (`research_checkpoint` → `research` op `checkpoint`).

## Installation

```bash
pi install npm:pi-deep-research-lean
```

Do not load this alongside another `pi-deep-research` wrapper to avoid registering duplicate tools.

## Usage

Run `/research [quick|standard|deep|exhaustive] <topic>` (or type `/skill:pi-deep-research <topic>` directly). The first explicit invocation reveals the `research` tool for the current session; the hidden skill body then drives the same tool:

```text
research
```

Search with `op: search` plus `query`/`queries`, read a promising result with `op: extract` plus `url`, and after each search round submit progress with `op: checkpoint` — obeying the CONTINUE/PROCEED verdict before reporting, exactly as the upstream tool requires.

## Versions

- Lean wrapper: `0.4.1-lean.1`
- Upstream dependency is pinned to `pi-deep-research@0.4.1`.

## Development

```bash
npm install
npm run check
```

## License

MIT. This project wraps the MIT-licensed [`pi-deep-research`](https://github.com/fank/pi-deep-research).
