import { readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadSkills, parseSkillBlock } from "@earendil-works/pi-coding-agent";
import type { ExtensionAPI, ExtensionContext, Skill } from "@earendil-works/pi-coding-agent";

export const ACTIVATION_ENTRY = "matt-pocock-skills-activated";

const PACKAGE_ROOT = fileURLToPath(new URL("./", import.meta.url));
const SKILLS_ROOT = canonicalPath(fileURLToPath(new URL("./skills/", import.meta.url)));
const LOCK = JSON.parse(readFileSync(new URL("./skills-lock.json", import.meta.url), "utf8"));
const DEPENDENCY_SKILLS = loadDependencySkills();

function canonicalPath(filePath: string): string {
	try {
		return realpathSync(filePath);
	} catch {
		return path.resolve(filePath);
	}
}

function loadDependencySkills(): Skill[] {
	const { skills, diagnostics } = loadSkills({
		cwd: PACKAGE_ROOT,
		agentDir: PACKAGE_ROOT,
		skillPaths: LOCK.skills.map((skill: { path: string }) => path.join(PACKAGE_ROOT, skill.path)),
		includeDefaults: false,
	});
	const errors = diagnostics.filter((diagnostic) => diagnostic.type === "error");
	if (errors.length > 0) throw new Error(`Bundled skill load failed: ${JSON.stringify(errors)}`);
	return skills.filter((skill) => !skill.disableModelInvocation);
}

function isBundledSkillPath(filePath: string): boolean {
	const relative = path.relative(SKILLS_ROOT, canonicalPath(filePath));
	return relative !== "" && relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function isActivated(ctx: ExtensionContext): boolean {
	return ctx.sessionManager
		.getBranch()
		.some((entry) => entry.type === "custom" && entry.customType === ACTIVATION_ENTRY);
}

export default function activate(pi: ExtensionAPI): void {
	pi.on("before_agent_start", (event, ctx) => {
		const block = event.messageType === "user" ? parseSkillBlock(event.prompt) : null;
		const invoked = block !== null && isBundledSkillPath(block.location);
		const alreadyActive = isActivated(ctx);

		if (invoked && !alreadyActive) pi.appendEntry(ACTIVATION_ENTRY, { skill: block.name });

		if (!invoked && !alreadyActive) return;
		const existing = new Set(event.systemPromptOptions.skills.map((skill) => skill.name));
		const missing = DEPENDENCY_SKILLS.filter((skill) => !existing.has(skill.name));
		event.systemPromptOptions.skills = [...event.systemPromptOptions.skills, ...missing];
	});
}
