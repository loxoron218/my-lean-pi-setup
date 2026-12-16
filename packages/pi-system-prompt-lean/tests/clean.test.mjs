import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
const {
  default: activate,
  cleanPromptText,
  BASH_SNIPPET_SUFFIX,
  FILE_OPS_RULE,
  PI_VERSION,
} = await jiti.import("../index.ts");

assert.equal(PI_VERSION, "1.7.0");

describe("pinned upstream phrases", () => {
  it("suffix is 23 chars (6 tokens)", () => {
    assert.equal(BASH_SNIPPET_SUFFIX.length, 23);
  });
  it("rule ends with removable 18-char tail (5 tokens)", () => {
    assert.ok(FILE_OPS_RULE.endsWith(" like ls, rg, find"));
    assert.equal(" like ls, rg, find".length, 18);
  });
});

describe("cleanPromptText", () => {
  it("strips both phrases, leaves rest identical", () => {
    assert.equal(
      cleanPromptText(
        "- bash: Execute bash commands (ls, grep, find, etc.)\n- Use bash for file operations like ls, rg, find\n- Be concise in your responses",
      ),
      "- bash: Execute bash commands\n- Use bash for file operations\n- Be concise in your responses",
    );
  });
  it("is idempotent and spares PowerShell variants", () => {
    const variant =
      "Use bash or PowerShell for file operations like listing, searching, and finding files";
    assert.equal(cleanPromptText(variant), variant);
    const once = cleanPromptText("- bash: Execute bash commands (ls, grep, find, etc.)");
    assert.equal(cleanPromptText(once), once);
  });
});

describe("activate", () => {
  const fakePi = () => {
    const handlers = {};
    return { handlers, on: (event, handler) => { handlers[event] = handler; } };
  };
  it("mutates bash snippet and returns cleaned prompt", async () => {
    const pi = fakePi();
    activate(pi);
    const event = {
      systemPrompt:
        "- bash: Execute bash commands (ls, grep, find, etc.)\n- Use bash for file operations like ls, rg, find",
      systemPromptOptions: { toolSnippets: { bash: "Execute bash commands (ls, grep, find, etc.)" } },
    };
    const result = await pi.handlers["before_agent_start"](event);
    assert.equal(event.systemPromptOptions.toolSnippets.bash, "Execute bash commands");
    assert.equal(
      result.systemPrompt,
      "- bash: Execute bash commands\n- Use bash for file operations\n- read takes files only; list directories with bash (pipe-free: use rg/fd, no * | $)\n- ls before reading guessed paths\n- if a user decision blocks progress, use ask_user_question (normal mode) or plan op=question (/plan active) — never a plain-text closing question; explore the repo first when it can answer",
    );
  });
  it("inserts the guardrail right after the file-ops rule, not at the end", async () => {
    const pi = fakePi();
    activate(pi);
    const event = {
      systemPrompt:
        "- bash: Execute bash commands (ls, grep, find, etc.)\n- Use bash for file operations like ls, rg, find\n- Be concise in your responses",
      systemPromptOptions: { toolSnippets: { bash: "Execute bash commands (ls, grep, find, etc.)" } },
    };
    const result = await pi.handlers["before_agent_start"](event);
    assert.equal(
      result.systemPrompt,
      "- bash: Execute bash commands\n- Use bash for file operations\n- read takes files only; list directories with bash (pipe-free: use rg/fd, no * | $)\n- ls before reading guessed paths\n- if a user decision blocks progress, use ask_user_question (normal mode) or plan op=question (/plan active) — never a plain-text closing question; explore the repo first when it can answer\n- Be concise in your responses",
    );
  });
  it("does not duplicate the guardrail when already present", async () => {
    const pi = fakePi();
    activate(pi);
    const event = {
      systemPrompt:
        "- bash: Execute bash commands (ls, grep, find, etc.)\n- Use bash for file operations like ls, rg, find\n- read takes files only; list directories with bash (pipe-free: use rg/fd, no * | $)\n- ls before reading guessed paths",
      systemPromptOptions: { toolSnippets: { bash: "Execute bash commands (ls, grep, find, etc.)" } },
    };
    const result = await pi.handlers["before_agent_start"](event);
    assert.equal(
      result.systemPrompt,
      "- bash: Execute bash commands\n- Use bash for file operations\n- read takes files only; list directories with bash (pipe-free: use rg/fd, no * | $)\n- ls before reading guessed paths\n- if a user decision blocks progress, use ask_user_question (normal mode) or plan op=question (/plan active) — never a plain-text closing question; explore the repo first when it can answer",
    );
  });
  it("does not duplicate the ask rule when already present", async () => {
    const pi = fakePi();
    activate(pi);
    const event = {
      systemPrompt:
        "- Use bash for file operations\n- read takes files only; list directories with bash (pipe-free: use rg/fd, no * | $)\n- ls before reading guessed paths\n- if a user decision blocks progress, use ask_user_question (normal mode) or plan op=question (/plan active) — never a plain-text closing question; explore the repo first when it can answer",
      systemPromptOptions: { toolSnippets: { bash: "Execute bash commands" } },
    };
    assert.equal(await pi.handlers["before_agent_start"](event), undefined);
  });
  it("migrates the legacy guardrail to the pipe-free form", async () => {
    const pi = fakePi();
    activate(pi);
    const event = {
      systemPrompt:
        "- bash: Execute bash commands (ls, grep, find, etc.)\n- Use bash for file operations like ls, rg, find\n- read takes files only; list directories with bash",
      systemPromptOptions: { toolSnippets: { bash: "Execute bash commands (ls, grep, find, etc.)" } },
    };
    const result = await pi.handlers["before_agent_start"](event);
    assert.equal(
      result.systemPrompt,
      "- bash: Execute bash commands\n- Use bash for file operations\n- read takes files only; list directories with bash (pipe-free: use rg/fd, no * | $)\n- ls before reading guessed paths\n- if a user decision blocks progress, use ask_user_question (normal mode) or plan op=question (/plan active) — never a plain-text closing question; explore the repo first when it can answer",
    );
  });
  it("returns undefined when prompt is already clean", async () => {
    const pi = fakePi();
    activate(pi);
    const event = {
      systemPrompt: "clean",
      systemPromptOptions: { toolSnippets: { bash: "Execute bash commands" } },
    };
    assert.equal(await pi.handlers["before_agent_start"](event), undefined);
  });
});
