import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";

const root = new URL("..", import.meta.url).pathname;
const packagesDir = join(root, "packages");

// Pi discovers package resources through conventional directories or the
// `pi` manifest key in package.json. A package without it is silently
// ignored: it installs fine but registers no tools, commands, or skills.
// (pi-context-view-lean@0.7.2-lean.0 shipped exactly this bug: installed,
// listed, but no /context command.)
test("every package declares its Pi entry point or skills via the pi key", () => {
	for (const directory of readdirSync(packagesDir)) {
		const packageDir = join(packagesDir, directory);
		const manifest = JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8"));
		if (existsSync(join(packageDir, "index.ts"))) {
			const extensions = manifest.pi?.extensions;
			assert.ok(
				Array.isArray(extensions) && extensions.includes("./index.ts"),
				`${directory}: package.json needs "pi": { "extensions": ["./index.ts"] } or Pi will not load its extension`,
			);
		} else {
			const skills = manifest.pi?.skills;
			assert.ok(
				Array.isArray(skills) && skills.length > 0,
				`${directory}: skills-only package.json needs a non-empty "pi": { "skills": [...] } manifest`,
			);
		}
	}
});
