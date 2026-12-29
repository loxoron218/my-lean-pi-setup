# pi-mattpocock-skills-lean

Bundles the engineering skills from [Matt Pocock's skills](https://github.com/mattpocock/skills) for Pi, pinned to upstream commit [`06b275a`](https://github.com/mattpocock/skills/commit/06b275a6e43b27490095b4cde0136068b7ac79466b1a9f9e4351bdd477ddbb2b). The 13 entry skills are explicit `/skill:<name>` commands. The 11 model-invoked dependency skills are not registered with Pi at startup; an extension adds them to Pi's native skill catalog after a bundled skill starts a workflow in the session branch.

> More lean extensions in the [my-lean-pi-setup monorepo](https://github.com/loxoron218/my-lean-pi-setup)

## Startup footprint

<!-- token-benchmark:benchmark:start -->
With only this skill package enabled, package-added context at startup (before a workflow starts):

| Variant | Breakdown | Total |
| --- | --- | ---: |
| Lean `pi-mattpocock-skills-lean@1.3.2-lean.4` | nothing always-on | **0** |
| Upstream `mattpocock/skills@06b275a` | skill descriptions (1,245) | **1,245** |

<sub>Method: Pi 1.4.0, each variant measured in its own temporary process with an empty working directory and configuration. Package tools, package-provided skill descriptions and `before_agent_start` additions are counted; built-in tools, unrelated skills, context files, session history, user messages, other extensions, runtime UI and slash commands are not. Skill-package entries report the larger of Pi's pre-hook base catalog and first-request context. Tokens are estimated as `ceil(characters / 4)`, not billed tokens.</sub>
<!-- token-benchmark:benchmark:end -->

The upstream row loads the complete 24-skill snapshot without the extension. The Lean package registers only the 13 entry skills, whose frontmatter keeps them out of the model catalog, and adds no tools or prompt text. Because the 11 dependencies are not registered with Pi, both the fresh `/context` view and the first model request contain 0 package tokens.

Once a bundled skill starts a workflow, the extension adds the 11 dependency descriptions to Pi's native catalog, restoring the same 1,245-token block on each request until that session branch ends. That post-activation state is not part of the startup benchmark.

The startup benchmark counts package-provided skill descriptions and reports the larger of Pi's pre-hook base catalog and first-request context, so filtering only in a hook cannot claim savings the startup view still shows. It uses `ceil(characters / 4)`, a character-proxy estimate rather than provider tokenizer billing. The rest of the system prompt, built-in tools, unrelated skills, conversation history, and slash commands are excluded.

Pi's interactive startup lists the 13 entry skills under **Skills** and the package under **Extensions**. Dependencies are injected into model-facing prompt options after activation, not registered as Pi resources.

## Bundled skills

20 engineering skills and four productivity dependencies:

- Entry skills (invoked explicitly with `/skill:<name>`): `ask-matt`, `grill-with-docs`, `implement`, `implement-spec`, `improve-codebase-architecture`, `retro`, `setup-matt-pocock-skills`, `to-spec`, `to-tickets`, `triage`, `wayfinder`, plus productivity `grill-me` and `handoff`.
- Dependency skills (not registered as Pi commands; loaded by workflows through Pi's native skill flow): `code-review`, `codebase-design`, `diagnosing-bugs`, `domain-modeling`, `grilling`, `pr`, `prototype`, `research`, `tdd`, `wizard`, and `writing-for-agents`.

Upstream invocation metadata is preserved: the 13 entry skills keep `disable-model-invocation: true`, while the 11 dependency skills stay model-invoked. Only the 13 entry skills are declared in the Pi manifest. The extension loads the dependency records from the bundled snapshot and injects them into Pi's native catalog after activation. Supporting files are copied unchanged, and each `SKILL.md` gets one Pi adaptation note.

## Workflow

For a project, start with `grill-with-docs`. For a large project:

1. Run `/skill:setup-matt-pocock-skills` once per repository.
2. Run `/skill:grill-with-docs` to pin down the work.
3. If the work is too large for one session, use `/skill:wayfinder`.
4. Turn the agreed direction into `/skill:to-spec`, then `/skill:to-tickets`.
5. Use `/skill:implement-spec`; its slices run TDD while working and a code review afterward.

Use the `prototype` or `research` dependency skill only for a blocking unknown, `diagnosing-bugs` when the bug is unclear, and `/skill:ask-matt` when you are unsure which skill fits. These dependency skills do not have direct `/skill:` commands; workflows invoke them model-side after activation. Do not open with `wayfinder`, `to-tickets`, or `implement-spec` before the problem is understood. These conventions are documentation only: the package adds no startup router or extra system prompt.

## Installation

```bash
pi install npm:pi-mattpocock-skills-lean
```

Pi 1.3.0 or newer is required. Use this package instead of separately installing the same upstream skills, otherwise Pi can discover duplicate names. This package bundles the skills; nothing is copied from the internet at install or run time.

## How it works

- The Pi manifest registers only the 13 entry skill directories and the activation extension. `/skill:<name>` works for those entry skills.
- Before any workflow starts, no bundled skill contributes model context: Pi never registers the 11 dependencies, and the 13 entry skills are excluded by their frontmatter. Both `/context` and the first request therefore report 0 package tokens.
- Invoking an entry skill with `/skill:<entry>` lets Pi expand it natively. The extension recognizes that bundled location in the expanded `<skill>` block, records a branch-scoped session marker, and appends the 11 dependency skill records to Pi's native `<available_skills>` section. Deduplication keeps any already-loaded skill with the same name. Pi then activates dependencies normally. Resumed branches keep the marker; a different branch is evaluated independently.
- The extension registers no tools or commands and adds no prompt text. After activation, the dependency descriptions add 1,245 tokens to each request on that branch until the session branch changes. Because dependencies are not Pi resources, direct `/skill:<dependency>` commands are unavailable.
- A marked note after each skill's frontmatter explains that Pi has no `Skill` tool. When upstream instructions say to call the Skill tool for a dependency, the model loads it through Pi's native skill list instead. Subagents receive the absolute `SKILL.md` path for each dependency they need.

## Development

```bash
npm install
npm run check
```

Snapshot refresh instructions are in [MAINTENANCE.md](./MAINTENANCE.md). The package version is the upstream repository version plus a lean suffix; the exact upstream commit and per-file hashes of the adapted files are in [skills-lock.json](./skills-lock.json).

## License

MIT. The bundled skills are from the MIT-licensed [`mattpocock/skills`](https://github.com/mattpocock/skills); see [LICENSE.upstream](./LICENSE.upstream).
