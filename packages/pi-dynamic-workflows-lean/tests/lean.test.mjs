import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, describe, it } from "node:test";
import { createJiti } from "jiti";

const packageRoot = fileURLToPath(new URL("../", import.meta.url));
const jiti = createJiti(import.meta.url);
const { default: activateExtension } = await jiti.import("../index.ts");

const tempRoots = [];
after(async () => {
  await Promise.all(tempRoots.map((root) => rm(root, { recursive: true, force: true })));
});

function stubCtx(cwd, mode = "print") {
  const ui = new Proxy(
    {
      notify() {},
      setStatus() {},
      setWidget() {
        return () => {};
      },
    },
    {
      get(target, prop) {
        if (prop in target) return target[prop];
        if (prop === "then") return undefined;
        return () => undefined;
      },
    },
  );
  return {
    cwd,
    hasUI: true,
    mode,
    isIdle: () => true,
    ui,
    sessionManager: {
      getSessionId: () => "test-session",
      getSessionFile: () => join(cwd, "session.jsonl"),
    },
  };
}

async function setup(t, active = ["read", "bash"]) {
  const root = await mkdtemp(join(tmpdir(), "pi-dwf-lean-"));
  tempRoots.push(root);
  const cwd = join(root, "project");
  await mkdir(cwd, { recursive: true });
  process.env.PI_CODING_AGENT_DIR = join(root, "agent");
  process.env.HOME = root;

  const tools = [];
  const commands = new Map();
  const handlers = new Map();
  const activeSets = [];
  let activeTools = [...active];
  let sent = 0;
  const messages = [];
  const userMessages = [];
  const pi = {
    registerTool(tool) {
      tools.push(tool);
    },
    registerCommand(name, command) {
      commands.set(name, command);
    },
    registerMessageRenderer() {},
    getCommands() {
      return [...commands.keys()].map((name) => ({ name }));
    },
    getAllTools() {
      return tools;
    },
    getActiveTools() {
      return [...activeTools];
    },
    setActiveTools(names) {
      activeSets.push([...names]);
      activeTools = [...names];
    },
    on(event, handler) {
      const list = handlers.get(event) ?? [];
      list.push(handler);
      handlers.set(event, list);
      return () => {};
    },
    off() {},
    appendEntry() {},
    events: { emit() {}, on() { return () => {}; } },
    async sendMessage(message, options) {
      sent += 1;
      messages.push({ message, options });
    },
    async sendUserMessage(message, options) {
      sent += 1;
      userMessages.push({ message, options });
    },
  };

  await activateExtension(pi);
  const ctx = stubCtx(cwd);
  const emit = async (event, payload = {}) => {
    let result;
    for (const handler of handlers.get(event) ?? []) result = await handler(payload, ctx);
    return result;
  };
  t.after(async () => {
    await emit("session_shutdown", { reason: "quit" });
  });

  return { root, cwd, ctx, pi, tools, commands, handlers, activeSets, emit, sent: () => sent, messages, userMessages };
}

async function start(h) {
  await h.emit("session_start", { reason: "startup" });
}

async function writeSavedWorkflow(root, name = "quick") {
  const dir = join(root, "agent", "workflows", "saved");
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, `${name}.json`),
    JSON.stringify({
      name,
      description: "Test saved workflow",
      script: `export const meta = { name: "${name}", description: "Test saved workflow" };\nreturn "ok";`,
      parameters: {},
      savedAt: new Date().toISOString(),
    }),
  );
}

async function input(h, text) {
  let result;
  for (const fn of h.handlers.get("input") ?? []) {
    result = await fn({ text, source: "interactive", streamingBehavior: undefined }, h.ctx);
  }
  return result;
}

async function beforeAgentStart(h, prompt = "hello") {
  const event = { prompt, systemPrompt: "BASE", systemPromptOptions: { sections: {} } };
  let result;
  for (const handler of h.handlers.get("before_agent_start") ?? []) result = await handler(event, h.ctx);
  return { event, result };
}

async function idleForcedRun(h, args) {
  const before = h.userMessages.length;
  await h.commands.get("workflows").handler(args, h.ctx);
  assert.equal(h.userMessages.length, before + 1);
  const { message, options } = h.userMessages.at(-1);
  const { result } = await beforeAgentStart(h, message);
  assert.equal(result?.message?.customType, "workflow-run");
  return { prompt: message, options, content: result.message.content };
}

describe("registration and scheduling", () => {
  it("registers both upstream tools as inactive deferred tools without touching active tools", async (t) => {
    const h = await setup(t);
    assert.deepEqual(
      h.tools.map((tool) => tool.name),
      ["workflow", "workflow_control"],
    );
    for (const tool of h.tools) {
      assert.equal(tool.defaultActive, false);
      assert.equal(tool.exposure, "deferred");
      assert.equal(typeof tool.execute, "function");
      assert.equal(typeof tool.description, "string");
      assert.ok(tool.description.length > 0);
      assert.equal(typeof tool.parameters, "object");
    }
    assert.deepEqual(h.activeSets, []);
  });

  it("blocks dormant workflow calls and allows them once armed", async (t) => {
    const h = await setup(t);
    await start(h);

    for (const toolName of ["workflow", "workflow_control"]) {
      const blocked = await h.emit("tool_call", { toolName, input: {} });
      assert.equal(blocked.block, true);
      assert.match(blocked.reason, /dormant until workflows are armed/);
    }
    assert.equal(await h.emit("tool_call", { toolName: "read", input: {} }), undefined);

    await input(h, "please use a workflow for this");
    for (const toolName of ["workflow", "workflow_control"]) {
      assert.equal(await h.emit("tool_call", { toolName, input: {} }), undefined);
    }
  });

  it("keeps both tools dormant through startup and model request", async (t) => {
    const h = await setup(t);
    await start(h);
    assert.deepEqual(h.pi.getActiveTools(), ["read", "bash"]);
    assert.deepEqual(h.activeSets, []);
    const { event, result } = await beforeAgentStart(h);
    assert.equal(result, undefined);
    assert.deepEqual(event.systemPromptOptions.sections, {});
  });

  it("copies both hidden skills with references and examples", async () => {
    const manifest = JSON.parse(await readFile(join(packageRoot, "package.json"), "utf8"));
    assert.deepEqual(manifest.pi.skills, ["./skills/workflow-authoring", "./skills/workflow-patterns"]);
    for (const skillDir of manifest.pi.skills) {
      const text = await readFile(join(packageRoot, skillDir, "SKILL.md"), "utf8");
      assert.match(text, /^---[\s\S]*\ndisable-model-invocation: true\n/);
      assert.equal(text.includes("/skill:"), false);
    }
    const patterns = await readFile(join(packageRoot, "skills/workflow-patterns/SKILL.md"), "utf8");
    assert.match(patterns, /read `\.\.\/workflow-authoring\/SKILL\.md`/);
    assert.equal(/see the workflow-authoring skill/i.test(patterns), false);
    const authoring = await readdir(join(packageRoot, "skills/workflow-authoring"));
    assert.ok(authoring.includes("examples"));
    assert.ok(authoring.includes("references"));
    assert.ok((await readdir(join(packageRoot, "skills/workflow-authoring/examples"))).length > 0);
    assert.ok((await readdir(join(packageRoot, "skills/workflow-authoring/references"))).length > 0);
  });
});

describe("semantic arming", () => {
  it("arms both tools on the keyword input and keeps them through turn_end with skill pointer", async (t) => {
    const h = await setup(t, ["read", "bash", "custom"]);
    await start(h);
    h.activeSets.length = 0;

    const result = await input(h, "please use a workflow to review this repository");
    assert.equal(result.action, "continue");
    assert.deepEqual(h.pi.getActiveTools(), ["read", "bash", "custom", "workflow", "workflow_control"]);

    const { event } = await beforeAgentStart(h, "please use a workflow to review this repository");
    const pointer = event.systemPromptOptions.sections.pi_dynamic_workflows_lean_skills;
    assert.match(pointer, /workflow-authoring\/SKILL\.md/);
    assert.match(pointer, /workflow-patterns\/SKILL\.md/);

    await h.emit("turn_end", {});
    assert.deepEqual(h.pi.getActiveTools(), ["read", "bash", "custom", "workflow", "workflow_control"]);
  });

  it("does not arm on ordinary interactive text", async (t) => {
    const h = await setup(t);
    await start(h);
    h.activeSets.length = 0;

    const result = await input(h, "please explain this function");
    assert.equal(result.action, "continue");
    assert.deepEqual(h.pi.getActiveTools(), ["read", "bash"]);
    assert.deepEqual(h.activeSets, []);
  });

  it("arms on a user-configured keyword trigger", async (t) => {
    const h = await setup(t);
    await start(h);
    await h.commands.get("workflows-trigger").handler("set shipit", h.ctx);
    h.activeSets.length = 0;

    await input(h, "shipit this migration");
    assert.deepEqual(h.pi.getActiveTools(), ["read", "bash", "workflow", "workflow_control"]);
  });

  it("arms on substantive standing-effort input and preserves upstream's directive", async (t) => {
    const h = await setup(t);
    await start(h);
    await h.commands.get("effort").handler("high", h.ctx);
    h.activeSets.length = 0;

    const text = "Investigate and fix the failing parser tests across the project";
    const result = await input(h, text);
    assert.equal(result.action, "continue");
    assert.deepEqual(h.pi.getActiveTools(), ["read", "bash", "workflow", "workflow_control"]);

    const { event, result: beforeResult } = await beforeAgentStart(h, text);
    assert.equal(beforeResult, undefined);
    assert.match(event.systemPromptOptions.sections.pi_dynamic_workflows_armed, /Effort: HIGH/);
    assert.match(event.systemPromptOptions.sections.pi_dynamic_workflows_lean_skills, /workflow-authoring/);
  });

  it("arms on /workflows run but not workflow management commands", async (t) => {
    const h = await setup(t);
    await start(h);
    h.activeSets.length = 0;

    await h.commands.get("workflows").handler("list", h.ctx);
    assert.deepEqual(h.pi.getActiveTools(), ["read", "bash"]);
    assert.deepEqual(h.activeSets, []);
    const sentBeforeRun = h.sent();

    await h.commands.get("workflows").handler("run summarize the changelog", h.ctx);
    assert.deepEqual(h.pi.getActiveTools(), ["read", "bash", "workflow", "workflow_control"]);
    assert.equal(h.sent(), sentBeforeRun + 1);
  });

  it("accepts per-command run effort modifiers and aliases without changing session effort", async (t) => {
    const h = await setup(t);
    await start(h);
    h.activeSets.length = 0;

    const ultra = await idleForcedRun(h, "run ultra fix the failing tests");
    assert.deepEqual(h.pi.getActiveTools(), ["read", "bash", "workflow", "workflow_control"]);
    assert.equal(ultra.options.deliverAs, "followUp");
    assert.equal(ultra.prompt, "fix the failing tests");
    assert.match(ultra.content, /^fix the failing tests\n/);
    assert.match(ultra.content, /Effort: ULTRA/);
    assert.doesNotMatch(ultra.content, /Effort: HIGH/);

    const exhaustive = await idleForcedRun(h, "run exhaustive fix the failing tests");
    assert.equal(exhaustive.prompt, ultra.prompt);
    assert.equal(exhaustive.content, ultra.content);

    const high = await idleForcedRun(h, "run high check the API");
    assert.match(high.content, /^check the API\n/);
    assert.match(high.content, /Effort: HIGH/);
    assert.doesNotMatch(high.content, /Effort: ULTRA/);

    const thorough = await idleForcedRun(h, "run thorough check the API");
    assert.equal(thorough.prompt, high.prompt);
    assert.equal(thorough.content, high.content);

    await h.commands.get("effort").handler("ultra", h.ctx);
    const off = await idleForcedRun(h, "run off answer directly");
    assert.equal(off.prompt, "answer directly");
    assert.doesNotMatch(off.content, /Effort: (HIGH|ULTRA)/);

    const standard = await idleForcedRun(h, "run standard answer directly");
    assert.equal(standard.prompt, off.prompt);
    assert.equal(standard.content, off.content);
    assert.deepEqual(h.pi.getActiveTools(), ["read", "bash", "workflow", "workflow_control"]);
  });

  it("sends upstream's self-contained workflow-run message on busy turns", async (t) => {
    const h = await setup(t);
    await start(h);
    h.ctx.isIdle = () => false;

    await h.commands.get("workflows").handler("run exhaustive alias check", h.ctx);
    const message = h.messages.at(-1).message;
    assert.equal(message.customType, "workflow-run");
    assert.match(message.content, /^alias check\n/);
    assert.match(message.content, /Effort: ULTRA/);
  });

  it("arms both tools when a saved workflow's run event activates workflow_control", async (t) => {
    const h = await setup(t);
    await writeSavedWorkflow(h.root);
    await start(h);
    assert.ok(h.commands.has("quick"));
    h.activeSets.length = 0;

    await h.commands.get("quick").handler("", h.ctx);
    assert.deepEqual(h.pi.getActiveTools(), ["read", "bash", "workflow", "workflow_control"]);
  });

  it("strips tools the host adds while dormant instead of treating them as user actions", async (t) => {
    const h = await setup(t);
    await start(h);
    h.pi.setActiveTools(["read", "workflow"]);

    const { event } = await beforeAgentStart(h);
    assert.deepEqual(h.pi.getActiveTools(), ["read"]);
    assert.equal(event.systemPromptOptions.sections.pi_dynamic_workflows_lean_skills, undefined);
  });
});

describe("session lifecycle", () => {
  it("resets arming and the skill pointer on a new session", async (t) => {
    const h = await setup(t);
    await start(h);
    await input(h, "use a workflow for this");
    assert.deepEqual(h.pi.getActiveTools(), ["read", "bash", "workflow", "workflow_control"]);

    await h.emit("session_start", { reason: "new" });
    assert.deepEqual(h.pi.getActiveTools(), ["read", "bash"]);
    const { event } = await beforeAgentStart(h);
    assert.equal(event.systemPromptOptions.sections.pi_dynamic_workflows_lean_skills, undefined);
  });

  it("restores dormant active tools on shutdown", async (t) => {
    const h = await setup(t);
    await start(h);
    await input(h, "use a workflow for this");
    await h.emit("session_shutdown", { reason: "quit" });
    assert.deepEqual(h.pi.getActiveTools(), ["read", "bash"]);
  });
});
