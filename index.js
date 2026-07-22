// SPDX-License-Identifier: MIT

// `@boardwalk-labs/setup` — the one-command entry point. It is intentionally tiny and
// dependency-free: its only job is to make sure the Boardwalk CLI is on the machine and then hand off
// to `boardwalk setup`, which does all the real work (log in, detect your coding agent, install its
// plugin + skills + wire the control-plane MCP server). Keeping the logic in the CLI means one tested
// code path — this shim exists only so `npx @boardwalk-labs/setup` works before the CLI is installed.
//
// Resolution order:
//   1. `boardwalk` already on PATH → run `boardwalk setup` directly.
//   2. else `npm install -g @boardwalk-labs/cli`, then run it.
//   3. else (global install unavailable, e.g. no permissions) → `npx @boardwalk-labs/cli setup`.
//
// The spawn seam is injected so the branch logic is unit-tested without touching npm/PATH.

import { spawnSync } from "node:child_process";

/** The published CLI package this shim bootstraps. */
export const CLI_PKG = "@boardwalk-labs/cli";

/** The PATH-probe command for a platform (`where` on Windows, `which` elsewhere). */
export function whichCmd(platform) {
  return platform === "win32" ? "where" : "which";
}

/** Default spawn: run to completion, normalize to `{ status }` (127 when the binary can't be spawned). */
function realSpawn(cmd, args, opts) {
  const result = spawnSync(cmd, args, opts);
  if (result.error) return { status: 127 };
  return { status: result.status ?? 0 };
}

/**
 * Ensure the CLI is present, then run `boardwalk setup <...args>`. Returns the child's exit code.
 * `deps` (spawn/log/platform) are injected in tests; in production they default to the real ones.
 */
export function main(args = [], deps = {}) {
  const platform = deps.platform ?? process.platform;
  const spawn = deps.spawn ?? realSpawn;
  const log = deps.log ?? ((line) => console.log(line));
  const shell = platform === "win32"; // Windows resolves npm/npx/boardwalk shims only via the shell.

  const has = (cmd) => spawn(whichCmd(platform), [cmd], { stdio: "ignore", shell }).status === 0;
  const run = (cmd, cmdArgs) => spawn(cmd, cmdArgs, { stdio: "inherit", shell }).status ?? 1;

  if (has("boardwalk")) {
    return run("boardwalk", ["setup", ...args]);
  }

  log("Installing the Boardwalk CLI (@boardwalk-labs/cli)…");
  const installed = run("npm", ["install", "-g", CLI_PKG]);
  if (installed === 0 && has("boardwalk")) {
    return run("boardwalk", ["setup", ...args]);
  }

  log("Global install unavailable — running the wizard via npx…");
  return run("npx", ["-y", `${CLI_PKG}@latest`, "setup", ...args]);
}
