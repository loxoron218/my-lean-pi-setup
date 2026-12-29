import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const inputPath = process.argv[2];
if (!inputPath) throw new Error("Usage: node measure-extension-worker.mjs <input.json>");

const input = JSON.parse(await readFile(inputPath, "utf8"));
if (path.resolve(process.cwd()) !== path.resolve(input.cwd)) {
  throw new Error(`Worker cwd isolation failed: ${process.cwd()} !== ${input.cwd}`);
}
const globalRoot = process.env.PI_GLOBAL_NODE_MODULES ?? resolveGlobalNodeModules();
const piModulePath = process.env.PI_CODING_AGENT_MODULE
  ?? path.join(globalRoot, "@earendil-works", "pi-coding-agent", "dist", "index.js");
const {
  createAgentSession,
  DefaultResourceLoader,
  SessionManager,
  SettingsManager,
  formatSkillsForPrompt,
} = await import(pathToFileURL(piModulePath).href);

const skillPackageMode = input.mode === "skill-package";
if (!skillPackageMode && typeof input.extensionPath !== "string") {
  throw new Error("Extension measurement requires extensionPath.");
}
if (skillPackageMode && (!Array.isArray(input.skillPaths) || input.skillPaths.some((item) => typeof item !== "string"))) {
  throw new Error("Skill-package measurement requires skillPaths.");
}
const extensionPaths = input.extensionPath ? [input.extensionPath] : [];
const skillPaths = skillPackageMode ? input.skillPaths : [];

const settingsManager = SettingsManager.create(input.cwd, input.agentDir);
const loader = new DefaultResourceLoader({
  cwd: input.cwd,
  agentDir: input.agentDir,
  settingsManager,
  additionalExtensionPaths: extensionPaths,
  additionalSkillPaths: skillPaths,
  noExtensions: true,
  noSkills: true,
  noPromptTemplates: true,
  noThemes: true,
  noContextFiles: true,
});

await loader.reload();
const loaded = loader.getExtensions();
if (loaded.errors?.length) {
  throw new Error(`Extension load failed: ${JSON.stringify(loaded.errors)}`);
}

const { session, extensionsResult } = await createAgentSession({
  cwd: input.cwd,
  agentDir: input.agentDir,
  settingsManager,
  resourceLoader: loader,
  sessionManager: SessionManager.inMemory(),
  noTools: "builtin",
});
const extensionErrors = [];
const removeErrorListener = session._extensionRunner.onError((error) => extensionErrors.push(error));

try {
  await session.bindExtensions({ mode: "print" });
  if (extensionErrors.length > 0) {
    throw new Error(`Extension bind failed: ${JSON.stringify(extensionErrors)}`);
  }

  const activeAtBind = new Set(session.getActiveToolNames());
  const snippets = session._baseSystemPromptOptions?.toolSnippets ?? {};
  const tools = session.getAllTools()
    .filter((tool) => activeAtBind.has(tool.name))
    .map((tool) => {
      const guidelines = Array.isArray(tool.promptGuidelines)
        ? tool.promptGuidelines
        : tool.promptGuidelines
          ? [tool.promptGuidelines]
          : [];
      const parametersJson = JSON.stringify(tool.parameters ?? {});
      const definitionChars = `${tool.name}: ${tool.description}\n${parametersJson}`.length;
      const snippetChars = snippets[tool.name] ? `\n- ${tool.name}: ${snippets[tool.name]}`.length : 0;
      const guidelineChars = guidelines.reduce((sum, guideline) => sum + `\n- ${guideline.trim()}`.length, 0);
      const chars = definitionChars + snippetChars + guidelineChars;
      return {
        name: tool.name,
        chars,
        tokens: Math.ceil(chars / 4),
        descriptionChars: tool.description.length,
        schemaChars: parametersJson.length,
        snippetChars,
        guidelineChars,
        source: tool.sourceInfo?.source ?? "extension",
      };
    });

  const initialSystemPrompt = session.systemPrompt;
  const baseOptions = session._baseSystemPromptOptions;
  const baseSkills = [...(baseOptions?.skills ?? [])];
  const runner = session._extensionRunner;
  let finalSystemPrompt;
  let finalOptions;
  let renderSystemPrompt;
  let eventResult;
  if (runner.emitBeforeAgentStart.length >= 4) {
    // Pi 0.x / 1.0: (prompt, images, systemPrompt, options) -> { systemPrompt?, messages? }
    eventResult = await runner.emitBeforeAgentStart("", undefined, initialSystemPrompt, baseOptions);
    finalSystemPrompt = eventResult?.systemPrompt ?? initialSystemPrompt;
  } else {
    // Pi 1.1+: (prompt, images, options) -> { systemPromptOptions, messages }. Handlers either
    // add named sections to the options or force a whole prompt; render the result the way
    // the session does.
    const { buildSystemPrompt } = await import(
      pathToFileURL(path.join(path.dirname(piModulePath), "core", "system-prompt.js")).href
    );
    renderSystemPrompt = buildSystemPrompt;
    // Pi 1.2+ takes (trigger, options) instead of (prompt, images, options).
    eventResult = runner.emitBeforeAgentStart.length === 2
      ? await runner.emitBeforeAgentStart({ prompt: "", images: undefined }, baseOptions)
      : await runner.emitBeforeAgentStart("", undefined, baseOptions);
    finalOptions = eventResult?.systemPromptOptions ?? baseOptions;
    finalSystemPrompt = buildSystemPrompt(finalOptions);
  }
  if (extensionErrors.length > 0) {
    throw new Error(`Extension event failed: ${JSON.stringify(extensionErrors)}`);
  }
  const eventMessagesJson = JSON.stringify(eventResult?.messages ?? []);
  const eventMessageChars = eventResult?.messages?.length ? eventMessagesJson.length : 0;
  const toolTokens = tools.reduce((sum, tool) => sum + tool.tokens, 0);

  if (skillPackageMode) {
    if (!renderSystemPrompt || !finalOptions) {
      throw new Error("Skill-package measurement requires Pi 1.1 or newer.");
    }
    const baseSkillChars = formatSkillsForPrompt(baseSkills).length;
    const firstSkills = [...(finalOptions.skills ?? [])];
    const firstSkillChars = formatSkillsForPrompt(firstSkills).length;
    const baseSkillTokens = Math.ceil(baseSkillChars / 4);
    const firstSkillTokens = Math.ceil(firstSkillChars / 4);
    const basePrompt = renderSystemPrompt({ ...baseOptions, skills: baseSkills });
    const firstPromptWithBaseSkills = renderSystemPrompt({ ...finalOptions, skills: baseSkills });
    const nonSkillSystemDeltaChars = Math.max(0, firstPromptWithBaseSkills.length - basePrompt.length);
    const firstPromptDeltaTokens = Math.ceil(nonSkillSystemDeltaChars / 4) + Math.ceil(eventMessageChars / 4);
    const baseTokens = baseSkillTokens + toolTokens;
    const firstRequestTokens = firstSkillTokens + toolTokens + firstPromptDeltaTokens;
    const firstWins = firstRequestTokens >= baseTokens;
    const totalTokens = firstWins ? firstRequestTokens : baseTokens;
    const skillTokens = firstWins ? firstSkillTokens : baseSkillTokens;
    const promptDeltaChars = firstWins ? nonSkillSystemDeltaChars + eventMessageChars : 0;
    const promptDeltaTokens = firstWins ? firstPromptDeltaTokens : 0;

    const piPackagePath = path.resolve(path.dirname(piModulePath), "..", "package.json");
    const piPackage = JSON.parse(await readFile(piPackagePath, "utf8"));
    const loadedPaths = extensionsResult.extensions?.map((extension) => extension.path ?? extension.name ?? "unknown") ?? [];
    if (input.extensionPath) {
      const expectedPath = path.resolve(input.extensionPath);
      if (!loadedPaths.some((loadedPath) => typeof loadedPath === "string" && path.resolve(loadedPath) === expectedPath)) {
        throw new Error(`Expected extension was not loaded: ${expectedPath}; loaded=${JSON.stringify(loadedPaths)}`);
      }
    }

    await writeFile(input.resultPath, `${JSON.stringify({
      mode: "skill-package",
      extensionPath: input.extensionPath ?? null,
      loaded: loadedPaths,
      cwd: process.cwd(),
      activeToolNames: [...activeAtBind],
      tools,
      toolTokens,
      baseTokens,
      firstRequestTokens,
      skillTokens,
      promptDeltaChars,
      promptDeltaTokens,
      eventMessageChars,
      totalTokens,
      piVersion: piPackage.version ?? "unknown",
    }, null, 2)}\n`, "utf8");
  } else {
  const promptDeltaChars = finalSystemPrompt.length - initialSystemPrompt.length + eventMessageChars;
  // Estimate the added characters directly: rounding both prompts separately made the result
  // depend on the base prompt length (which includes the temp cwd path) and drift by 1 token.
  const promptDeltaTokens = Math.ceil((finalSystemPrompt.length - initialSystemPrompt.length) / 4)
    + Math.ceil(eventMessageChars / 4);

  const piPackagePath = path.resolve(path.dirname(piModulePath), "..", "package.json");
  const piPackage = JSON.parse(await readFile(piPackagePath, "utf8"));

  const loadedPaths = extensionsResult.extensions?.map((extension) => extension.path ?? extension.name ?? "unknown") ?? [];
  const expectedPath = path.resolve(input.extensionPath);
  if (!loadedPaths.some((loadedPath) => typeof loadedPath === "string" && path.resolve(loadedPath) === expectedPath)) {
    throw new Error(`Expected extension was not loaded: ${expectedPath}; loaded=${JSON.stringify(loadedPaths)}`);
  }

  await writeFile(input.resultPath, `${JSON.stringify({
    extensionPath: input.extensionPath,
    loaded: loadedPaths,
    cwd: process.cwd(),
    activeToolNames: [...activeAtBind],
    tools,
    toolTokens,
    promptDeltaChars,
    promptDeltaTokens,
    eventMessageChars,
    totalTokens: toolTokens + promptDeltaTokens,
    piVersion: piPackage.version ?? "unknown",
  }, null, 2)}\n`, "utf8");
  }
} finally {
  removeErrorListener();
  session.dispose();
}

function resolveGlobalNodeModules() {
  try {
    if (process.platform === "win32") {
      const command = process.env.ComSpec ?? "cmd.exe";
      return execFileSync(command, ["/d", "/s", "/c", "npm root -g"], { encoding: "utf8" }).trim();
    }
    return execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim();
  } catch (error) {
    if (process.platform === "win32" && process.env.APPDATA) {
      return path.join(process.env.APPDATA, "npm", "node_modules");
    }
    throw error;
  }
}
