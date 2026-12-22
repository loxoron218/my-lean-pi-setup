// pi-permission-system-lean — description-only facade over @gotgenes/pi-permission-system.
//
// Upstream 57.0.0 registers four slash commands and zero tools, so there are
// no tool schemas to trim. The whole saving is in the command descriptions:
// 380 chars upstream vs 189 here. The command names, handlers, event
// subscriptions, and the entire permission-enforcement engine (per-turn tool
// hiding, allow/ask/deny gates, subagent forwarding, service publication) run
// the original upstream code untouched.
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// The upstream package's exports map only exposes "." (the cross-extension
// service surface), so the extension entry point is unreachable by package
// subpath and must be reached by file path. Which file path depends on the
// installer layout: pi installs extensions flat (upstream sits alongside as a
// sibling), while a local `npm install` nests it under ./node_modules.
// Prefer the sibling; fall back to the nested copy.
export function resolveUpstreamEntry(fromDir: string): string {
  const candidates = [
    path.join(fromDir, "../@gotgenes/pi-permission-system/src/index.ts"),
    path.join(fromDir, "node_modules/@gotgenes/pi-permission-system/src/index.ts"),
  ];
  return candidates.find((p) => existsSync(p)) ?? candidates[0];
}

type UpstreamActivate = (pi: ExtensionAPI) => void;

const { default: upstreamActivate } = (await import(
  pathToFileURL(resolveUpstreamEntry(path.dirname(fileURLToPath(import.meta.url)))).href
)) as unknown as { default: UpstreamActivate };

const UPSTREAM_VERSION = "57.0.0";

type RegisterCommandOptions = Parameters<ExtensionAPI["registerCommand"]>[1];

// Trimmed per the lean rules: say each thing once. Keeps the nouns that say
// what each command configures (permission-system logging, dialog,
// auto-approve; deferred asks, session scope; rules; unrestricted logging);
// drops the verb, the package-name prefix, and the authorizer-chain jargon.
export const LEAN_DESCRIPTIONS: Record<string, string> = {
  "permission-system:settings": "Permission-system logging, dialog, and auto-approve",
  "permission-system:auto-approve": "Auto-approve deferred asks for this session",
  "permission-system:rules": "Every rule in effect, filtered as you type",
  "permission-system:unrestricted": "Allow every tool call, including denies, with logging",
};

function capturePi(pi: ExtensionAPI): ExtensionAPI {
  return new Proxy(pi, {
    get(target, prop, receiver) {
      if (prop === "registerCommand") {
        return (name: string, options: RegisterCommandOptions) => {
          const description = LEAN_DESCRIPTIONS[name] ?? options.description;
          target.registerCommand(name, { ...options, description });
        };
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

export default function leanActivate(pi: ExtensionAPI): void {
  upstreamActivate(capturePi(pi));
}

export { UPSTREAM_VERSION };
