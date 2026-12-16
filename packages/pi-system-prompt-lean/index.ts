// pi-system-prompt-lean — strip ls/grep/find mentions from pi core's prompt.
//
// Pi 1.7.0 builds two prompt fragments that name file tools:
// - tools section: bash snippet "Execute bash commands (ls, grep, find, etc.)"
//   (bashToolSystemPromptContribution.snippet)
// - rules section: "Use bash for file operations like ls, rg, find" (buildRules,
//   emitted exactly when bash is enabled without the grep/find/ls tools — i.e.
//   the lean `--exclude-tools grep,find,ls` setup).
// Neither has an opt-out, so this extension rewrites both on every run.
// No tools, commands, or skills. List AFTER all prompt-contributing extensions:
// a later full-prompt return would clobber this override.
import type { BeforeAgentStartEvent, ExtensionAPI } from "@earendil-works/pi-coding-agent";

export const PI_VERSION = "1.7.0";
export const BASH_SNIPPET_SUFFIX = " (ls, grep, find, etc.)";
export const BASH_SNIPPET_CLEAN = "Execute bash commands";
export const FILE_OPS_RULE = "Use bash for file operations like ls, rg, find";
export const FILE_OPS_RULE_CLEAN = "Use bash for file operations";
// Guardrail for the lean setup: without ls/grep/find tools the model may
// misuse read for listing. Inserted after FILE_OPS_RULE_CLEAN only when
// FILE_OPS_RULE is present. No origin suffix: pi auto-attributes only
// structured tool contributions, which a forced full-prompt override bypasses
// (a natively routed line would never reach the model), and such markers are
// prompt text anyway, so they save no tokens.
export const READ_USAGE_RULE = "- read takes files only; list directories with bash (pipe-free: use rg/fd, no * | $)";
export const EXISTENCE_RULE = "- ls before reading guessed paths";
// Trigger for the structured ask tools, which their lean descriptions no
// longer argue for: a decision/blocker goes through the tool for the mode,
// never a plain-text closing question (explore first if the repo answers it).
export const ASK_RULE =
  "- if a user decision blocks progress, use ask_user_question (normal mode) or plan op=question (/plan active) — never a plain-text closing question; explore the repo first when it can answer";
const LEGACY_READ_RULE = "- read takes files only; list directories with bash";

// Pure rewrite, exported for tests. Removes only the two pinned phrases.
export function cleanPromptText(text: string): string {
  return text
    .replace(BASH_SNIPPET_CLEAN + BASH_SNIPPET_SUFFIX, BASH_SNIPPET_CLEAN)
    .replace(FILE_OPS_RULE, FILE_OPS_RULE_CLEAN);
}

export default function activate(pi: ExtensionAPI): void {
  pi.on("before_agent_start", async (event: BeforeAgentStartEvent) => {
    // Fix the stored options too, so transcript sections.tools rebuild clean
    // on subsequent tool changes. Guarded: snippet may be customized already.
    const snippets = event.systemPromptOptions.toolSnippets;
    if (typeof snippets?.["bash"] === "string" && snippets["bash"].includes(BASH_SNIPPET_SUFFIX)) {
      snippets["bash"] = cleanPromptText(snippets["bash"]);
    }
    // Fix the request head now. The rules bullet is auto-generated with no
    // opt-out, so only a full-prompt return removes it; pi projects it onto
    // the request while transcript sections keep evolving normally.
    // The guardrail goes right after the file-ops rule it belongs with,
    // not at the end of the prompt.
    const leanSetup = event.systemPrompt.includes(FILE_OPS_RULE);
    let next = cleanPromptText(event.systemPrompt);
    if (next.includes(LEGACY_READ_RULE) && !next.includes(READ_USAGE_RULE)) {
      next = next.replace(LEGACY_READ_RULE, `${READ_USAGE_RULE}\n${EXISTENCE_RULE}`);
    }
    if (leanSetup && !next.includes(READ_USAGE_RULE)) {
      next = next.replace(FILE_OPS_RULE_CLEAN, `${FILE_OPS_RULE_CLEAN}\n${READ_USAGE_RULE}\n${EXISTENCE_RULE}`);
    } else if (next.includes(READ_USAGE_RULE) && !next.includes(EXISTENCE_RULE)) {
      next = next.replace(READ_USAGE_RULE, `${READ_USAGE_RULE}\n${EXISTENCE_RULE}`);
    }
    if (next.includes(EXISTENCE_RULE) && !next.includes(ASK_RULE)) {
      next = next.replace(EXISTENCE_RULE, `${EXISTENCE_RULE}\n${ASK_RULE}`);
    }
    if (next !== event.systemPrompt) return { systemPrompt: next };
  });
}
