// Preserve upstream invocation metadata and explain how to activate dependencies
// without Pi's absent Skill tool. Kept idempotent for snapshot refreshes.
const ADAPTATION_START = "<!-- pi-adaptation:start -->";
const ADAPTATION_END = "<!-- pi-adaptation:end -->";
const ADAPTATION_NOTE = `${ADAPTATION_START}
> **Pi runtime:** This bundle has no \`Skill\` tool. Whenever the instructions below say to call the Skill tool, load the named bundled skill through Pi's native skill list (read the \`SKILL.md\` path shown there). When delegating to a subagent, pass the absolute \`SKILL.md\` path for each dependency it needs.
${ADAPTATION_END}`;

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;
const ADAPTATION_BLOCK = new RegExp(
	`${ADAPTATION_START.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\s\\S]*?${ADAPTATION_END.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\r?\\n?`,
	"g",
);

export function adaptSkill(raw) {
	const match = FRONTMATTER.exec(raw);
	if (!match) throw new Error("SKILL.md must start with YAML frontmatter");

	const frontmatter = match[0].replace(/\r\n/g, "\n").replace(/\n*$/, "\n");
	const body = raw
		.slice(match[0].length)
		.replace(ADAPTATION_BLOCK, "")
		.replace(/^\r?\n+/, "");

	return `${frontmatter}\n${ADAPTATION_NOTE}\n\n${body}`;
}

export function adaptationNote() {
	return ADAPTATION_NOTE;
}
