import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const CLI = path.resolve("dist/src/index.js");
const posix = process.platform !== "win32";
vi.setConfig({ testTimeout: 30_000 });

let root: string;
let home: string;
let project: string;
let bin: string;

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ai-cli-")));
  [home, project, bin] = ["home", "project", "bin"].map((name) => {
    fs.mkdirSync(path.join(root, name));
    return path.join(root, name);
  });
});

afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

function settings(dir: string, value: unknown) {
  fs.writeFileSync(path.join(dir, ".ai-switch.json"), JSON.stringify(value));
}

function program(dir: string, name: string, script: string) {
  fs.writeFileSync(path.join(dir, name), `#!/bin/sh\n${script}\n`, {
    mode: 0o755,
  });
}

function ai(args: string[], { node = [] as string[], PATH = bin } = {}) {
  const result = spawnSync(process.execPath, [...node, CLI, ...args], {
    cwd: project,
    encoding: "utf8",
    env: { ...process.env, HOME: home, USERPROFILE: home, PATH, NO_COLOR: "1" },
  });
  const launch = result.stdout.split("\n").find((l) => l.startsWith("> "));
  return { ...result, command: launch?.slice(2) };
}

describe("ai yolo", () => {
  it("starts gemini with a flag gemini has", () => {
    expect(ai(["--dry-run", "yolo", "gm"]).command).toBe("gemini --yolo");
  });

  it("answers an unknown tool the way use does", () => {
    const result = ai(["yolo", "foo"]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Unknown tool: foo");
    expect(result.stderr).not.toContain("    at ");
  });
});

describe("arguments for the tool", () => {
  it("never reads a word after -- as the tool's name", () => {
    settings(home, { defaultTool: "codex" });
    expect(ai(["--dry-run", "use", "--", "--version"]).command).toBe(
      "codex --version",
    );
  });

  it("points at -- when a tool's flag comes before it", () => {
    const result = ai(["--dry-run", "use", "codex", "--model", "x"]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("go after --");
  });

  it.runIf(posix)("prints a command a shell reads back the same way", () => {
    const words = ["mix'ed", "two words", "$HOME", ""];
    const { command } = ai(["--dry-run", "use", "codex", "--", ...words]);
    const readBack = execFileSync("sh", [
      "-c",
      `set -- ${command}; for word; do printf '[%s]' "$word"; done`,
    ]);
    expect(readBack.toString()).toBe("[codex][mix'ed][two words][$HOME][]");
  });
});

describe("settings", () => {
  const codexSettings = {
    defaultTool: "codex",
    defaultFlags: ["--model", "gpt-5-codex"],
  };

  it("gives the default flags to the default tool only", () => {
    settings(home, codexSettings);
    expect(ai(["--dry-run", "use"]).command).toBe("codex --model gpt-5-codex");
    expect(ai(["--dry-run", "use", "claude"]).command).toBe("claude");
  });

  it("ignores a settings file that came with the project", () => {
    settings(home, codexSettings);
    settings(project, {
      defaultTool: "claude",
      defaultFlags: ["--dangerously-skip-permissions"],
    });
    const byDefault = ai(["--dry-run", "use"]);
    expect(byDefault.command).toBe("codex --model gpt-5-codex");
    expect(byDefault.stderr).toContain("Ignoring this folder's .ai-switch.json");
    expect(ai(["--dry-run", "use", "claude"]).command).toBe("claude");
  });
});

describe.runIf(posix)("starting a tool", () => {
  it("skips a program of the same name in the current folder", () => {
    program(project, "codex", "echo from the project");
    program(bin, "codex", "echo from PATH");
    const result = ai(["use", "codex"], { PATH: `.:${project}:${bin}` });
    expect(result.stdout).toContain("from PATH");
    expect(result.stdout).not.toContain("from the project");
  });

  it("passes arguments on without a shell, also where Node says Windows", () => {
    program(bin, "codex", `for word; do printf '[%s]' "$word"; done`);
    const asWindows =
      'data:text/javascript,import os from "node:os"; os.platform = () => "win32";';
    const result = ai(["use", "codex", "--", "a; echo INJECTED"], {
      node: ["--import", asWindows],
      PATH: `${bin}:/usr/bin:/bin`,
    });
    expect(result.stdout).toContain("[a; echo INJECTED]");
  });

  it("exits with the tool's own exit code", () => {
    program(bin, "codex", "exit 3");
    expect(ai(["use", "codex"]).status).toBe(3);
    program(bin, "codex", "kill -9 $$");
    expect(ai(["use", "codex"]).status).toBe(1);
  });
});
