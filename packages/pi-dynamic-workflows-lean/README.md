# pi-dynamic-workflows-lean

<!-- token-benchmark:summary:start -->
<p align="center"><img src="assets/chart.svg" alt="Always-on context: 1,924 tokens upstream, 0 Lean, 100.0% less" width="800"></p>
<!-- token-benchmark:summary:end -->
> More lean extensions in the [my-lean-pi-setup monorepo](https://github.com/loxoron218/my-lean-pi-setup)

[简体中文](./README_zh-CN.md)

A session-armed wrapper for [`@quintinshaw/pi-dynamic-workflows`](https://github.com/QuintinShaw/pi-dynamic-workflows) by QuintinShaw (with Michael Livs, original `pi-dynamic-workflows`). The upstream extension owns every tool schema, command, workflow engine, renderer, journal, and saved workflow. This wrapper keeps its two tools and two skills out of the session until the user requests or starts a workflow, then enables the complete upstream toolset for the rest of that session.

## Context Footprint Benchmark

<!-- token-benchmark:benchmark:start -->
With only this extension enabled, what the model reads on every turn:

| Variant | Breakdown | Total |
| --- | --- | ---: |
| Lean `pi-dynamic-workflows-lean@3.19.1` | nothing always-on | **0** |
| Upstream `@quintinshaw/pi-dynamic-workflows@3.19.1` | `workflow` (1,454) + `workflow_control` (470) | **1,924** |

<sub>Method: Pi 1.4.0, each variant measured in its own temporary process with an empty working directory and configuration. Package tools, package-provided skill descriptions and `before_agent_start` additions are counted; built-in tools, unrelated skills, context files, session history, user messages, other extensions, runtime UI and slash commands are not. Tokens are estimated as `ceil(characters / 4)`, not billed tokens.</sub>
<!-- token-benchmark:benchmark:end -->

## Core Features

* Complete upstream engine: `workflow` and `workflow_control` are proxied from upstream unchanged (same descriptions, schemas, execution, renderers, persistence, and controls); all upstream commands and lifecycle hooks stay registered.
* Dormant by default: both tools are published with `defaultActive: false` and `exposure: "deferred"`, so they stay out of the model prompt and codemode catalog until activation; dormant calls are blocked. Deferred exposure also lets Plan mode list them for explicit opt-in through `/plan tools` or `defaultPlanTools`.
* Session arming: the configured workflow keyword (default `workflow` / `workflows`), `/workflows run`, built-in or saved workflow commands, an explicit resume, or `/effort` on a substantive message activates both tools. Management and settings commands alone stay dormant.
* Armed for the rest of the session: after arming, both tools stay active through `turn_end` and upstream's one-turn keyword cleanup, while preserving unrelated active tools. A new session, `/new`, `/reload`, or shutdown resets to dormant.
* Hidden skills on demand: `workflow-authoring` and `workflow-patterns` ship with `disable-model-invocation: true`; while armed, a compact system-prompt pointer gives their installed `SKILL.md` paths. Explicit `/skill:workflow-authoring` and `/skill:workflow-patterns` invocation still works. `workflow-patterns` points directly to `../workflow-authoring/SKILL.md` instead of relying on another hidden skill being discovered.

## Installation

```bash
pi install npm:pi-dynamic-workflows-lean
```

Do not load this alongside the upstream `@quintinshaw/pi-dynamic-workflows` package; both register the same tools and commands. No workflow data migration is involved: the upstream journal and saved-workflow formats are unchanged.

## Usage

Nothing workflow-related is active at startup. Ask for a workflow using a trigger, run a built-in or saved workflow, or use `/effort` with a substantive request; both workflow tools become available and remain available until the session ends. Use `/workflows` for the upstream management UI and `/skill:workflow-authoring` to open the authoring guide explicitly.

In Plan mode, add `workflow` and `workflow_control` to `/plan tools` or `defaultPlanTools`, then start Plan mode again so the policy is captured. The Plan-mode gate still applies: without that explicit opt-in, workflow calls remain blocked by Plan mode.

Upstream owns standing `/effort` and per-run effort handling. The wrapper additionally accepts aliases for a one-off effort level immediately after `run`; it does not change the session's standing effort:

```text
/workflows run ultra <prompt>        # ULTRA (alias: exhaustive)
/workflows run high <prompt>         # HIGH (alias: thorough)
/workflows run off <prompt>          # no extra directive (alias: standard)
```

## Coexisting with pi-subagents

`pi-subagents` includes its own workflow engine and disables it for the session when it detects another `workflow` tool at startup, printing a warning. To make the chosen orchestrator explicit and silence that warning, pin `pi-subagents` off in `~/.pi/agent/subagents.json`:

```json
{ "workflowsEnabled": false }
```

Use `"workflowsEnabled": true` in `.pi/subagents.json` instead if you intentionally want both orchestrators; this opts out of the collision check and keeps both available.

## Rollback

Remove this package and, if needed, load upstream `@quintinshaw/pi-dynamic-workflows` instead (remove the local source entry from `~/.pi/agent/settings.json` if you added it manually). Both use the same `~/.pi/workflows` (or `$PI_CODING_AGENT_DIR/workflows`) journals and saved workflows, so no conversion or deletion is needed.

## Versions

- Lean wrapper: `3.19.1`
- Upstream dependency is pinned to `@quintinshaw/pi-dynamic-workflows@3.19.1`.

## Development

```bash
npm install
npm run check
```

## License

MIT. This project wraps the MIT-licensed [`@quintinshaw/pi-dynamic-workflows`](https://github.com/QuintinShaw/pi-dynamic-workflows); see `LICENSE`.
