// Adapt the Pi-specific skill headers and regenerate skills-lock.json.
// Update the upstream constants when refreshing to a new commit.
import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { adaptSkill } from "./adapt-skills.mjs";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const skillsRoot = path.join(packageRoot, "skills");

const UPSTREAM = {
	repository: "https://github.com/mattpocock/skills",
	commit: "06b275a6e43b27490095b4cde0136068b7ac79466b1a9f9e4351bdd477ddbb2b",
	version: "1.3.2",
	installer: "skills@1.10.1",
};

function frontmatter(raw) {
	const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(raw);
	if (!match) return {};
	const fields = {};
	for (const line of match[1].split(/\r?\n/)) {
		const pair = /^([a-z-]+):\s*(.*)$/.exec(line);
		if (!pair) continue;
		const value = pair[2].trim();
		fields[pair[1]] = value === "true" ? true : value === "false" ? false : value.replace(/^["']|["']$/g, "");
	}
	return fields;
}

async function filesIn(directory, prefix = "") {
	const entries = await readdir(directory, { withFileTypes: true });
	const files = [];
	for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
		if (entry.isSymbolicLink()) {
			throw new Error(`symlink not allowed in snapshot: ${path.join(directory, entry.name)}`);
		}
		const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
		if (entry.isDirectory()) {
			files.push(...(await filesIn(path.join(directory, entry.name), relative)));
		} else if (entry.isFile()) {
			const raw = await readFile(path.join(directory, entry.name));
			files.push({ path: relative, sha256: createHash("sha256").update(raw).digest("hex") });
		}
	}
	return files;
}

async function skillDirs() {
	const found = [];
	for (const category of (await readdir(skillsRoot, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
		if (!category.isDirectory()) continue;
		const categoryDir = path.join(skillsRoot, category.name);
		for (const entry of (await readdir(categoryDir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
			if (entry.isDirectory()) found.push(`${category.name}/${entry.name}`);
		}
	}
	return found;
}

const skills = [];
let adapted = 0;
let userInvoked = 0;
let modelInvoked = 0;
for (const relative of await skillDirs()) {
	const directory = path.join(skillsRoot, relative);
	const skillFile = path.join(directory, "SKILL.md");
	const original = await readFile(skillFile, "utf8");
	const raw = adaptSkill(original);
	if (raw !== original) {
		await writeFile(skillFile, raw);
		adapted++;
	}
	const meta = frontmatter(raw);
	if (typeof meta.name !== "string" || meta.name !== path.basename(directory)) {
		throw new Error(`${relative}: frontmatter name must match directory name`);
	}
	if (meta["disable-model-invocation"] === true) userInvoked++;
	else modelInvoked++;
	skills.push({
		name: meta.name,
		path: `skills/${relative}`,
		files: await filesIn(directory),
	});
}

const names = new Set();
for (const skill of skills) {
	if (names.has(skill.name)) throw new Error(`duplicate skill name: ${skill.name}`);
	names.add(skill.name);
}

const lock = { schemaVersion: 2, upstream: UPSTREAM, skills };
await writeFile(path.join(packageRoot, "skills-lock.json"), `${JSON.stringify(lock, null, 2)}\n`);
console.log(`Adapted ${adapted} skills; wrote ${skills.length} skills (${userInvoked} user-invoked, ${modelInvoked} model-invoked).`);
