import { execFileSync } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export function releaseTag(name, version) {
	return `${name}@${version}`;
}

export async function readPackageManifests(packagesDir) {
	const entries = await readdir(packagesDir, { withFileTypes: true });
	const manifests = [];
	for (const entry of entries.filter((item) => item.isDirectory()).map((item) => item.name).sort()) {
		const manifest = JSON.parse(await readFile(path.join(packagesDir, entry, "package.json"), "utf8"));
		manifests.push({ name: manifest.name, version: manifest.version });
	}
	return manifests;
}

export function defaultIsPublished(name, version) {
	try {
		execFileSync("npm", ["view", `${name}@${version}`, "version"], { stdio: "pipe" });
		return true;
	} catch {
		return false;
	}
}

export async function collectMissingTags(manifests, existingTags, isPublished = defaultIsPublished) {
	const known = new Set(existingTags);
	const missing = [];
	for (const { name, version } of manifests) {
		const tag = releaseTag(name, version);
		if (known.has(tag)) continue;
		if (await isPublished(name, version)) continue;
		missing.push(tag);
	}
	return missing;
}

const isMain =
	typeof process.argv[1] === "string" && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
	const setupRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
	const existing = execFileSync("git", ["tag", "--list"], { cwd: setupRoot, encoding: "utf8" })
		.split("\n")
		.map((line) => line.trim())
		.filter(Boolean);
	const manifests = await readPackageManifests(path.join(setupRoot, "packages"));
	for (const tag of await collectMissingTags(manifests, existing)) console.log(tag);
}
