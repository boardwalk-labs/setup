// SPDX-License-Identifier: MIT
import { test } from "node:test";
import assert from "node:assert/strict";
import { main, whichCmd, CLI_PKG } from "../index.js";

/** A spawn stub: `status(cmd, args)` decides each child's exit code; every call is recorded. */
function fakeSpawn(status) {
  const calls = [];
  const spawn = (cmd, args) => {
    calls.push({ cmd, args });
    return { status: status(cmd, args) };
  };
  return { spawn, calls };
}

const quiet = () => {};

test("whichCmd is `where` on Windows and `which` elsewhere", () => {
  assert.equal(whichCmd("win32"), "where");
  assert.equal(whichCmd("darwin"), "which");
  assert.equal(whichCmd("linux"), "which");
});

test("runs `boardwalk setup` directly when the CLI is already present", () => {
  const { spawn, calls } = fakeSpawn(() => 0); // which boardwalk → 0 (present)
  const code = main(["--yes"], { spawn, platform: "darwin", log: quiet });
  assert.equal(code, 0);
  assert.deepEqual(calls[0], { cmd: "which", args: ["boardwalk"] });
  const setup = calls.find((c) => c.cmd === "boardwalk");
  assert.deepEqual(setup.args, ["setup", "--yes"]);
});

test("installs the CLI, then runs setup, when it is missing but npm works", () => {
  let present = false;
  const { spawn, calls } = fakeSpawn((cmd) => {
    if (cmd === "which") return present ? 0 : 1; // absent until installed
    if (cmd === "npm") {
      present = true;
      return 0;
    }
    return 0;
  });
  const code = main([], { spawn, platform: "linux", log: quiet });
  assert.equal(code, 0);
  assert.ok(calls.some((c) => c.cmd === "npm" && c.args.join(" ") === `install -g ${CLI_PKG}`));
  assert.ok(calls.some((c) => c.cmd === "boardwalk"));
  assert.ok(!calls.some((c) => c.cmd === "npx")); // no fallback needed
});

test("falls back to npx when the global install fails", () => {
  const { spawn, calls } = fakeSpawn((cmd) => {
    if (cmd === "which") return 1; // never present
    if (cmd === "npm") return 1; // install fails
    if (cmd === "npx") return 0;
    return 1;
  });
  const code = main(["--harness", "codex"], { spawn, platform: "linux", log: quiet });
  assert.equal(code, 0);
  const npx = calls.find((c) => c.cmd === "npx");
  assert.deepEqual(npx.args, ["-y", `${CLI_PKG}@latest`, "setup", "--harness", "codex"]);
});
