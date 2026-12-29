# Maintenance

Upstream: [`@quintinshaw/pi-dynamic-workflows`](https://github.com/QuintinShaw/pi-dynamic-workflows), pinned to `3.17.0` in `dependencies` (exact pin; the setup benchmark test enforces it).

## What the wrapper does

- Activates the real upstream extension through an `ExtensionAPI` proxy: `workflow` and `workflow_control` are captured and registered with `exposure: "deferred"` and `defaultActive: false`. All other registrations, commands, lifecycle hooks, panels, delivery, persistence, and renderers pass through unchanged.
- Gates `workflow` and `workflow_control` calls through `tool_call` while dormant, so deferred/codemode discovery cannot invoke them before a real user workflow action arms the session. Deferred exposure also makes them selectable in Plan mode while inactive; Plan mode still requires explicit opt-in via `/plan tools` or `defaultPlanTools`.
- Suppresses upstream startup and shutdown lifecycle activation. While dormant, every upstream `setActiveTools` call has both workflow tools filtered out. When a non-lifecycle call tries to add either tool (keyword/configured trigger, `/effort` on a substantive message, `/workflows run`, built-in or saved workflow start, explicit resume), both tools are added and the session is armed.
- Once armed, `setActiveTools` unions both workflow tools, so upstream's one-turn keyword cleanup (`turn_end`) cannot hide `workflow` and a resumed/later workflow can still use `workflow_control`. Unrelated active tools are preserved. `session_start`, `session_shutdown`, and the wrappers' `before_agent_start` gate reset or enforce the dormant state; dormant host-added workflow tools are stripped at the next model request.
- Registers its own lifecycle hooks before upstream so reset runs first and upstream's startup/shutdown callbacks are wrapped while suppressed.
- Adds a compact `before_agent_start` section only while armed, pointing the model to the installed `SKILL.md` paths; if the host lacks named prompt sections, appends the same pointer to the whole prompt.
- Wraps the upstream `/workflows` command to support a per-invocation effort modifier after `run` (`off`/`high`/`ultra`, with aliases `standard`/`thorough`/`exhaustive`). It strips any standing effort directive from the upstream-generated `workflow-run` message and replaces it for that command only, leaving the session effort unchanged.

## Shipped skills (copied upstream assets)

- `skills/workflow-authoring/` and `skills/workflow-patterns/` are copies of the upstream `skills/` directories. The adaptations are `disable-model-invocation: true` in each `SKILL.md` frontmatter (keeping their descriptions out of the startup prompt while explicit `/skill:...` invocation still works) and replacing `workflow-patterns`'s "see the workflow-authoring skill" references with direct `../workflow-authoring/SKILL.md` file reads, since a hidden skill cannot invoke another hidden skill through the model catalog. While armed, the wrapper adds the compact path pointer described above.
- The package manifest exposes both directories via `pi.skills`.

## Upstream integration points

- `dist/pi-extension.js` is loaded from the directory of the resolved package entry (the package exports only `"."`). Its default export receives the real upstream renderer created with host `keyHint`/`getMarkdownTheme`, after installing host `createAgentSession` and `AgentSession` capture like upstream's `extensions/workflow.ts`.
- Tool and skill names, upstream's `registerTool` shape, lifecycle events, and `setActiveTools` behavior are the assumptions covered by tests. If upstream changes them, typecheck/tests fail at activation or the missing-tool check.

## Tracking a new upstream version

1. Bump `version` and the pinned `dependencies` entry together; keep them equal (first lean release per upstream).
2. Re-check upstream tool registration, lifecycle hooks, and every user action that adds `workflow` or `workflow_control`; update the activation tests if a new user path or management path appears.
3. Re-copy `skills/workflow-authoring/` and `skills/workflow-patterns/` from the pinned tarball and re-apply only `disable-model-invocation: true` in each `SKILL.md` plus the direct `../workflow-authoring/SKILL.md` file reference in `workflow-patterns`.
4. Re-check upstream `extensions/workflow.ts` for changes to host capture/renderer setup and mirror them in `index.ts`.
5. Run `npm run check` here, then `npm run benchmark` in `../../my-lean-pi-setup` to refresh `benchmarks/results.json` and all README blocks.
6. Update the Versions sections in both READMEs.

## pi-subagents overlap

`@tintinweb/pi-subagents` treats any registered `workflow` tool as a competing orchestrator and disables its own workflows for the session, warning once at startup. Pin `{ "workflowsEnabled": false }` in `~/.pi/agent/subagents.json` when this package is the chosen orchestrator; this preserves the same effective behavior without the warning.

## Rollback

Disable or uninstall this package and load upstream `@quintinshaw/pi-dynamic-workflows` (or remove the manual local source entry from Pi settings). The wrapper writes no separate storage and does not transform workflow data: upstream journals and saved workflows remain under `~/.pi/workflows` or `$PI_CODING_AGENT_DIR/workflows` and are usable by upstream directly.

## Benchmark

Measured by `scripts/benchmark-extensions.mjs` in `my-lean-pi-setup`: Pi in isolated temporary processes, only the extension under test enabled, tokens estimated as `ceil(characters / 4)`. Numbers in both READMEs are auto-generated — do not hand-edit between the markers.
