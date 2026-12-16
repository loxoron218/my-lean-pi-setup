// pi-dynamic-workflows-lean — session-armed wrapper around pi-dynamic-workflows.
//
// Upstream registers two deferred tools at startup and force-activates them when
// no active tool_search can discover them. This wrapper publishes the same tool
// definitions as inactive deferred tools, suppresses startup activation, gates
// dormant calls, and arms both tools for the rest of the session when upstream
// requests either one (the user's keyword, /effort, command, built-in, saved
// workflow, or resume action). Deferred exposure keeps them selectable in Plan
// mode while inactive without adding startup prompt context. Everything else
// stays upstream-owned through an ExtensionAPI proxy.
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { ExtensionAPI, ToolDefinition } from "@earendil-works/pi-coding-agent";

const WORKFLOW_TOOL = "workflow";
const WORKFLOW_CONTROL_TOOL = "workflow_control";
const WORKFLOW_TOOLS = new Set([WORKFLOW_TOOL, WORKFLOW_CONTROL_TOOL]);
const PROMPT_SECTION = "pi_dynamic_workflows_lean_skills";

type AnyTool = ToolDefinition<any, any, any>;
type EventHandler = (...args: any[]) => unknown;
type EffortLevel = "off" | "high" | "ultra";
type UpstreamExtension = {
  installHostCreateAgentSession: (createAgentSession: unknown, host: unknown) => void;
  installHostSessionCapture: (AgentSession: unknown) => void;
  createWorkflowResultRenderer: (keyHint: unknown, getMarkdownTheme: unknown) => unknown;
  default: (pi: ExtensionAPI, renderer?: unknown) => unknown;
};

const RUN_EFFORT_ALIASES: Record<string, EffortLevel> = {
  ultra: "ultra",
  exhaustive: "ultra",
  high: "high",
  thorough: "high",
  off: "off",
  standard: "off",
};

function parseRunEffort(args: string): { level: EffortLevel; prompt: string } | undefined {
  const match = /^run\s+(\S+)(?:\s+([\s\S]*))?$/i.exec(args.trim());
  if (!match) return undefined;
  const level = RUN_EFFORT_ALIASES[match[1].toLowerCase()];
  if (!level) return undefined;
  return { level, prompt: (match[2] ?? "").trim() };
}

function replaceEffortDirective(
  content: string,
  level: EffortLevel,
  effortDirective: (level: string) => string | undefined,
): string {
  let base = content;
  for (const existing of ["high", "ultra"] as const) {
    const directive = effortDirective(existing);
    const suffix = directive ? `\n\n${directive}` : "";
    if (suffix && base.endsWith(suffix)) {
      base = base.slice(0, -suffix.length);
      break;
    }
  }
  const directive = effortDirective(level);
  return directive ? `${base}\n\n${directive}` : base;
}

const SKILL_POINTER = [
  "## Dynamic workflow skills",
  "Workflow tools are armed for this session. When authoring or editing workflow JavaScript, or choosing a built-in workflow pattern, read the relevant installed skill:",
  `- workflow-authoring: ${fileURLToPath(new URL("./skills/workflow-authoring/SKILL.md", import.meta.url))}`,
  `- workflow-patterns: ${fileURLToPath(new URL("./skills/workflow-patterns/SKILL.md", import.meta.url))}`,
].join("\n");

function withWorkflowTools(names: readonly string[]): string[] {
  if (names.includes(WORKFLOW_TOOL) && names.includes(WORKFLOW_CONTROL_TOOL)) return [...names];
  const rest = names.filter((name) => !WORKFLOW_TOOLS.has(name));
  return [...rest, WORKFLOW_TOOL, WORKFLOW_CONTROL_TOOL];
}

function withoutWorkflowTools(names: readonly string[]): string[] {
  return names.filter((name) => !WORKFLOW_TOOLS.has(name));
}

function sameTools(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((name, index) => name === b[index]);
}

async function activate(pi: ExtensionAPI): Promise<void> {
  const host = await import("@earendil-works/pi-coding-agent");
  const upstreamMain = fileURLToPath(import.meta.resolve("@quintinshaw/pi-dynamic-workflows"));
  const upstream = (await import(
    pathToFileURL(join(dirname(upstreamMain), "pi-extension.js")).href
  )) as UpstreamExtension;
  const upstreamEffort = (await import(
    pathToFileURL(join(dirname(upstreamMain), "effort-command.js")).href
  )) as { effortDirective: (level: string) => string | undefined };

  let armed = false;
  let lifecycleDepth = 0;
  let commandEffort: EffortLevel | undefined;
  const tools = new Map<string, AnyTool>();

  const getHostActiveTools = (): string[] => pi.getActiveTools();
  const setHostActiveTools = (names: string[]): void => {
    if (!sameTools(getHostActiveTools(), names)) pi.setActiveTools(names);
  };

  function reconcile(): void {
    const current = getHostActiveTools();
    setHostActiveTools(armed ? withWorkflowTools(current) : withoutWorkflowTools(current));
  }

  function resetSession(): void {
    armed = false;
    reconcile();
  }

  function applyUpstreamActiveTools(names: string[]): void {
    if (lifecycleDepth > 0) {
      setHostActiveTools(withoutWorkflowTools(names));
      return;
    }
    if (armed) {
      setHostActiveTools(withWorkflowTools(names));
      return;
    }
    if (names.some((name) => WORKFLOW_TOOLS.has(name))) {
      armed = true;
      setHostActiveTools(withWorkflowTools(names));
      return;
    }
    setHostActiveTools(names);
  }

  function wrapLifecycle(handler: EventHandler): EventHandler {
    return (...args: unknown[]) => {
      lifecycleDepth += 1;
      try {
        const result = handler(...args);
        if (result && typeof (result as PromiseLike<unknown>).then === "function") {
          return Promise.resolve(result).finally(() => {
            lifecycleDepth -= 1;
          });
        }
        lifecycleDepth -= 1;
        return result;
      } catch (error) {
        lifecycleDepth -= 1;
        throw error;
      }
    };
  }

  // Register wrapper lifecycle hooks before upstream so its handlers see a
  // freshly reset gate, while upstream lifecycle callbacks run suppressed.
  pi.on("session_start", resetSession);
  pi.on("session_shutdown", resetSession);
  pi.on("tool_call", (event: any) => {
    if (!armed && WORKFLOW_TOOLS.has(event?.toolName)) {
      return {
        block: true,
        reason: `${event.toolName} is dormant until workflows are armed by an explicit workflow trigger, command, or substantive /effort request.`,
      };
    }
  });
  pi.on("before_agent_start", (event) => {
    reconcile();
    const sections = event.systemPromptOptions?.sections;
    if (sections) {
      if (armed) sections[PROMPT_SECTION] = SKILL_POINTER;
      else delete sections[PROMPT_SECTION];
      return;
    }
    if (armed) return { systemPrompt: `${event.systemPrompt}\n\n${SKILL_POINTER}` };
  });

  const upstreamPi = new Proxy(pi, {
    get(target, prop) {
      if (prop === "registerTool") {
        return (tool: AnyTool) => {
          if (!WORKFLOW_TOOLS.has(tool.name)) {
            target.registerTool(tool);
            return;
          }
          if (tools.has(tool.name)) throw new Error(`workflow wrapper: duplicate tool ${tool.name}`);
          tools.set(tool.name, tool);
          const { exposure: _exposure, ...definition } = tool;
          target.registerTool({ ...definition, defaultActive: false, exposure: "deferred" });
        };
      }
      if (prop === "getActiveTools") return getHostActiveTools;
      if (prop === "setActiveTools") return applyUpstreamActiveTools;
      if (prop === "registerCommand") {
        return (name: string, command: { handler: (args: string, ctx: any) => Promise<void> }) => {
          if (name !== "workflows") {
            target.registerCommand(name, command);
            return;
          }
          target.registerCommand(name, {
            ...command,
            async handler(args: string, ctx: any) {
              const parsed = parseRunEffort(args);
              if (!parsed) return command.handler(args, ctx);
              if (!parsed.prompt) {
                ctx.ui.notify(
                  "Usage: /workflows run [off|high|ultra] <prompt> — force a dynamic workflow from the prompt",
                  "warning",
                );
                return;
              }
              commandEffort = parsed.level;
              try {
                return await command.handler(`run ${parsed.prompt}`, ctx);
              } finally {
                commandEffort = undefined;
              }
            },
          });
        };
      }
      if (prop === "sendMessage") {
        return (message: any, options?: any) => {
          if (
            commandEffort !== undefined &&
            message?.customType === "workflow-run" &&
            typeof message.content === "string"
          ) {
            const content = replaceEffortDirective(
              message.content,
              commandEffort,
              upstreamEffort.effortDirective,
            );
            return target.sendMessage({ ...message, content }, options);
          }
          return target.sendMessage(message, options);
        };
      }
      if (prop === "on") {
        return (event: string, handler: EventHandler) => {
          const wrapped = event === "session_start" || event === "session_shutdown" ? wrapLifecycle(handler) : handler;
          return target.on(event as never, wrapped as never);
        };
      }
      const value = Reflect.get(target, prop, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });

  upstream.installHostCreateAgentSession(host.createAgentSession, host);
  upstream.installHostSessionCapture(host.AgentSession);
  const renderer = upstream.createWorkflowResultRenderer(host.keyHint, host.getMarkdownTheme);
  await upstream.default(upstreamPi, renderer);

  if (!tools.has(WORKFLOW_TOOL) || !tools.has(WORKFLOW_CONTROL_TOOL)) {
    const found = [...tools.keys()].join(", ") || "none";
    throw new Error(`workflow wrapper: upstream tools missing (found: ${found})`);
  }
}

export default activate;
