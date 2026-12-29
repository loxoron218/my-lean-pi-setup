# Maintenance

This package vendors a reviewed snapshot instead of copying skills at install time. `skills-lock.json` records the upstream commit, the package generation, and a SHA-256 hash of every adapted bundled file for review and integrity checks.

## Pin

- Repository: <https://github.com/mattpocock/skills>
- Commit: `06b275a6e43b27490095b4cde0136068b7ac79466b1a9f9e4351bdd477ddbb2b`
- Upstream repository version: `1.3.2`
- Package version: `1.3.2-lean.4`
- Approved scope: 20 `engineering` skills plus four `productivity` dependencies (`grilling`, `grill-me`, `handoff`, `writing-for-agents`)

The original provisioning used the pinned `skills@1.10.1` installer. Its `/tree/<full-sha>` URL did not clone a full commit SHA, so refresh instructions below check out the exact commit with Git and copy only the approved directories.

## Refresh the snapshot

1. Clone upstream and check out the chosen full commit:

   ```bash
   git clone https://github.com/mattpocock/skills.git /tmp/mattpocock-skills
   git -C /tmp/mattpocock-skills checkout <full-commit-sha>
   ```

2. Review the upstream diff since the pinned commit, including changes to skill instructions and bundled scripts. Skills are model directives and executable assets, so do not copy blindly.

3. Replace only the approved directories, preserving the category layout:

   - All 20 directories under `skills/engineering/` (see `skills-lock.json`).
   - `skills/productivity/grilling`, `grill-me`, `handoff`, `writing-for-agents`.

   Remove old skill directories that are no longer in the approved scope. Do not copy unrelated productivity or misc skills. `skills-lock.json` lists all 24 bundled skills; `package.json` `pi.skills` registers only the 13 user-invoked entry skills. If upstream reclassifies or adds a skill, update the approved scope, the manifest entry list, README, and the expected lists in `tests/lean.test.mjs`.

4. Update the upstream commit, version, and installer constants at the top of `scripts/write-lock.mjs`, and bump the package version in `package.json` to `<upstream-version>-lean.N` (start at 1 for a new upstream version, or increment N when re-vendoring the same version).

5. Regenerate adaptations and the lock, then run all checks:

   ```bash
   npm run lock:write
   npm run check
   ```

   `lock:write` runs `scripts/adapt-skills.mjs`: it preserves upstream frontmatter, replaces the single marked Pi note after the frontmatter, and hashes the resulting files. It is idempotent.

6. Check the generated review:

   - All 24 expected skills are present.
   - 13 entry skills still have `disable-model-invocation: true` and 11 dependency skills are model-invoked.
   - Every `SKILL.md` has exactly one `<!-- pi-adaptation:start -->` block with the native activation note.
   - No symlinks or unexpected file types were copied.
   - `LICENSE.upstream` still matches the upstream license, and README attribution and pin links still point at the correct commit.

7. Run the repository root checks, which verify package metadata and packaging:

   ```bash
   npm test
   ```

## Pi adaptation

Pi has no `Skill` tool, so the snapshot adds one short note to each `SKILL.md`. It tells the loaded workflow to use Pi's native skill list and to pass absolute paths to subagents. Update the note text in `scripts/adapt-skills.mjs` together with the tests.

The extension loads the 11 model-invoked dependency skills from `skills-lock.json` itself and injects them into Pi's native skill catalog only after a bundled skill is invoked. Because they are not in `pi.skills`, they are absent from Pi's base startup catalog and `/context` as well as the first request. It does not hardcode skill names: it recognizes bundled paths under `skills/` and relies on upstream invocation metadata. Update the expected 13/11 split in `tests/lean.test.mjs` if upstream reclassifies a skill.
