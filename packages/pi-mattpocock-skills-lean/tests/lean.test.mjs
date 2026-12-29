import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import { formatSkillsForPrompt, loadSkills } from "@earendil-works/pi-coding-agent";
import { createJiti } from "jiti";
import { adaptSkill, adaptationNote } from "../scripts/adapt-skills.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const LOCK = JSON.parse(await readFile(join(ROOT, "skills-lock.json"), "utf8"));
const MANIFEST = JSON.parse(await readFile(join(ROOT, "package.json"), "utf8"));
const jiti = createJiti(import.meta.url);
const { default: activate, ACTIVATION_ENTRY } = await jiti.import("../index.ts");

const DEPENDENCY_SKILLS = [
	"code-review",
	"codebase-design",
	"diagnosing-bugs",
	"domain-modeling",
	"grilling",
	"pr",
	"prototype",
	"research",
	"tdd",
	"wizard",
	"writing-for-agents",
].sort();
const ENTRY_SKILLS = [
	"ask-matt",
	"grill-with-docs",
	"grill-me",
	"handoff",
	"implement",
	"implement-spec",
	"improve-codebase-architecture",
	"retro",
	"setup-matt-pocock-skills",
	"to-spec",
	"to-tickets",
	"triage",
	"wayfinder",
].sort();
const ALL_SKILLS = [...DEPENDENCY_SKILLS, ...ENTRY_SKILLS].sort();

async function filesIn(directory, prefix = "") {
	const entries = await readdir(directory, { withFileTypes: true });
	const files = [];
	for (const entry of entries) {
		const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
		if (entry.isDirectory()) files.push(...(await filesIn(join(directory, entry.name), relative)));
		else if (entry.isFile()) files.push(relative);
	}
	return files;
}

function frontmatterMatch(raw) {
	return /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(raw);
}

function occurrences(text, needle) {
	return text.split(needle).length - 1;
}

function loadBundledSkills(paths) {
	const { skills, diagnostics } = loadSkills({
		cwd: ROOT,
		agentDir: ROOT,
		skillPaths: paths.map((path) => join(ROOT, path)),
		includeDefaults: false,
	});
	assert.deepEqual(diagnostics, []);
	return skills;
}

function registeredSkills() {
	return loadBundledSkills(MANIFEST.pi.skills);
}

function snapshotSkills() {
	return loadBundledSkills(LOCK.skills.map((skill) => skill.path));
}

function skillPrompt(skill, args) {
	const block = `<skill name="${skill.name}" location="${skill.filePath}">\n${skill.content ?? "body"}\n</skill>`;
	return args ? `${block}\n\n${args}` : block;
}

function createSession(initialBranch = [], extraSkills = []) {
	const branch = [...initialBranch];
	const appended = [];
	const handlers = [];
	const pi = {
		on(event, handler) {
			handlers.push({ event, handler });
		},
		appendEntry(customType, data) {
			const entry = { type: "custom", customType, data };
			branch.push(entry);
			appended.push(entry);
		},
		registerTool() {
			throw new Error("extension must not register tools");
		},
		registerCommand() {
			throw new Error("extension must not register commands");
		},
	};
	const ctx = { sessionManager: { getBranch: () => branch } };
	activate(pi);
	return {
		appended,
		assertSingleHandler() {
			assert.deepEqual(handlers.map((entry) => entry.event), ["before_agent_start"]);
		},
		run(prompt) {
			assert.equal(handlers.length, 1);
			const event = {
				messageType: "user",
				prompt,
				systemPromptOptions: { skills: [...registeredSkills(), ...extraSkills] },
			};
			handlers[0].handler(event, ctx);
			return event.systemPromptOptions.skills;
		},
	};
}

describe("vendored snapshot", () => {
	it("pins upstream by full commit and covers the approved skill set", () => {
		assert.equal(LOCK.schemaVersion, 2);
		assert.equal(LOCK.upstream.repository, "https://github.com/mattpocock/skills");
		assert.match(LOCK.upstream.commit, /^[0-9a-f]{64}$/);
		assert.deepEqual(LOCK.skills.map((skill) => skill.name).sort(), ALL_SKILLS);
		assert.deepEqual(
			[...new Set(LOCK.skills.map((skill) => skill.path.split("/")[1]))].sort(),
			["engineering", "productivity"],
		);
	});

	it("matches every vendored file hash and omits undeclared files", async () => {
		for (const skill of LOCK.skills) {
			const actual = (await filesIn(join(ROOT, skill.path))).sort();
			assert.deepEqual(actual, skill.files.map((file) => file.path).sort(), skill.path);
			for (const file of skill.files) {
				const raw = await readFile(join(ROOT, skill.path, file.path));
				assert.equal(createHash("sha256").update(raw).digest("hex"), file.sha256, `${skill.path}/${file.path}`);
			}
		}
	});

	it("registers only entry skills and keeps every dependency bundled", async () => {
		assert.deepEqual(MANIFEST.pi.extensions, ["./index.ts"]);
		assert.ok(MANIFEST.files.includes("index.ts"));
		assert.ok(existsSync(join(ROOT, "index.ts")));
		const entryPaths = LOCK.skills
			.filter((skill) => ENTRY_SKILLS.includes(skill.name))
			.map((skill) => `./${skill.path}`)
			.sort();
		assert.deepEqual([...MANIFEST.pi.skills].sort(), entryPaths);
		for (const skill of LOCK.skills) {
			const raw = await readFile(join(ROOT, skill.path, "SKILL.md"), "utf8");
			assert.ok(frontmatterMatch(raw), skill.name);
		}
	});
});

describe("Pi adaptation", () => {
	it("preserves upstream model-invoked and user-invoked boundaries", () => {
		const skills = snapshotSkills();
		assert.deepEqual(skills.map((skill) => skill.name).sort(), ALL_SKILLS);
		assert.deepEqual(
			skills.filter((skill) => !skill.disableModelInvocation).map((skill) => skill.name).sort(),
			DEPENDENCY_SKILLS,
		);
		assert.deepEqual(
			skills.filter((skill) => skill.disableModelInvocation).map((skill) => skill.name).sort(),
			ENTRY_SKILLS,
		);
	});

	it("adds one frontmatter-independent note to every skill", async () => {
		const note = adaptationNote();
		for (const skill of LOCK.skills) {
			const raw = await readFile(join(ROOT, skill.path, "SKILL.md"), "utf8");
			const match = frontmatterMatch(raw);
			const frontmatter = match[1].split(/\r?\n/);
			assert.equal(
				frontmatter.includes("disable-model-invocation: true"),
				ENTRY_SKILLS.includes(skill.name),
				skill.name,
			);
			assert.equal(occurrences(raw, "<!-- pi-adaptation:start -->"), 1, skill.name);
			assert.equal(occurrences(raw, "<!-- pi-adaptation:end -->"), 1, skill.name);
			assert.ok(raw.includes(note), skill.name);
			assert.ok(raw.indexOf("<!-- pi-adaptation:start -->") > match[0].length, skill.name);
		}
	});

	it("is idempotent on every bundled skill", async () => {
		for (const skill of LOCK.skills) {
			const raw = await readFile(join(ROOT, skill.path, "SKILL.md"), "utf8");
			assert.equal(adaptSkill(raw), raw, skill.name);
		}
	});
});

describe("native activation extension", () => {
	it("leaves every dependency description out of the startup catalog", () => {
		const session = createSession();
		const skills = session.run("hello");
		session.assertSingleHandler();
		assert.deepEqual(skills.map((skill) => skill.name).sort(), ENTRY_SKILLS);
		assert.equal(session.appended.length, 0);
		const prompt = formatSkillsForPrompt(skills);
		for (const name of DEPENDENCY_SKILLS) assert.doesNotMatch(prompt, new RegExp(`<name>${name}</name>`));
	});

	it("injects all dependencies into Pi's native catalog on the first invocation", () => {
		const session = createSession();
		const entry = registeredSkills().find((skill) => skill.name === "grill-with-docs");
		const first = session.run(skillPrompt(entry));
		assert.deepEqual(first.map((skill) => skill.name).sort(), ALL_SKILLS);
		assert.equal(session.appended.length, 1);
		assert.equal(session.appended[0].customType, ACTIVATION_ENTRY);
		const prompt = formatSkillsForPrompt(first);
		for (const name of DEPENDENCY_SKILLS) assert.match(prompt, new RegExp(`<name>${name}</name>`));

		const next = session.run("continue");
		assert.deepEqual(next.map((skill) => skill.name).sort(), ALL_SKILLS);
		assert.equal(session.appended.length, 1);
	});

	it("restores native activation from a branch marker and scopes it to that branch", () => {
		const marker = { type: "custom", customType: ACTIVATION_ENTRY, data: { skill: "grill-with-docs" } };
		const resumed = createSession([marker]);
		assert.deepEqual(resumed.run("continue").map((skill) => skill.name).sort(), ALL_SKILLS);
		assert.equal(resumed.appended.length, 0);

		const fresh = createSession();
		assert.deepEqual(fresh.run("continue").map((skill) => skill.name).sort(), ENTRY_SKILLS);
	});

	it("does not activate for a skill file outside this package", () => {
		const session = createSession();
		const fake = join(ROOT, "..", "grill-with-docs", "SKILL.md");
		const prompt = `<skill name="grill-with-docs" location="${fake}">\nbody\n</skill>`;
		assert.deepEqual(session.run(prompt).map((skill) => skill.name).sort(), ENTRY_SKILLS);
		assert.equal(session.appended.length, 0);
	});

	it("does not add a duplicate when a skill with the same name is already registered", () => {
		const existing = registeredSkills()[0];
		const duplicate = { ...existing, name: "tdd", filePath: join(ROOT, "other", "tdd", "SKILL.md") };
		const session = createSession([], [duplicate]);
		const entry = registeredSkills().find((skill) => skill.name === "grill-with-docs");
		const skills = session.run(skillPrompt(entry));
		const matches = skills.filter((skill) => skill.name === "tdd");
		assert.equal(matches.length, 1);
		assert.equal(matches[0].filePath, duplicate.filePath);
	});
});

describe("licensing", () => {
	it("keeps attribution for upstream and the lean package", async () => {
		for (const file of ["LICENSE", "LICENSE.upstream"]) {
			assert.match(await readFile(join(ROOT, file), "utf8"), /MIT License/);
		}
	});
});
