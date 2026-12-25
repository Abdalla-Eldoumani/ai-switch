#!/usr/bin/env node
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { Command } from "commander";
import inquirer from "inquirer";
import which from "which";
import { execa } from "execa";
import ora from "ora";
import chalk from "chalk";
import {
  ALIASES,
  CONFIG_FILENAME,
  TOOLS,
  ToolKey,
  AiSwitchConfig,
  getAliasesForTool,
  getInstallerChoices,
  getToolDefinition,
  loadConfig,
  normalizeToolKey,
  passthroughArgs,
  formatShellCommand,
  selectYoloFlag,
} from "./core.js";

const { version } = createRequire(import.meta.url)("../../package.json");

// Windows looks in the current folder before PATH, so a cloned project could
// bring its own "claude.cmd". Nothing found through the current folder counts.
async function findOnPath(bin: string): Promise<string | undefined> {
  const found = await which(bin, { all: true, nothrow: true });
  return found?.find(
    (file: string) =>
      path.isAbsolute(file) && path.dirname(file) !== process.cwd(),
  );
}

async function run(bin: string, args: string[], cwd?: string) {
  const file = await findOnPath(bin);
  if (!file) throw new Error(`${bin} is not on your PATH`);
  return execa(file, args, { stdio: "inherit", reject: false, cwd });
}

// A project's own settings file could pick the tool and its flags for whoever
// cloned it, so only the one in the home folder is read.
function readConfig(): AiSwitchConfig {
  const home = os.homedir();
  const cwd = process.cwd();
  if (cwd !== home && fs.existsSync(path.join(cwd, CONFIG_FILENAME))) {
    console.warn(
      chalk.yellow(
        `Ignoring this folder's ${CONFIG_FILENAME}. Settings come from ${path.join(home, CONFIG_FILENAME)}.`,
      ),
    );
  }
  return loadConfig(home, console);
}

async function ensureInstalled(
  toolKey: ToolKey,
  dryRun: boolean,
): Promise<boolean> {
  const tool = getToolDefinition(toolKey);
  if (await findOnPath(tool.bin)) {
    return true;
  }

  if (dryRun) {
    console.log(
      chalk.yellow(
        `[dry-run] ${tool.pretty} is not installed. Would prompt to install.`,
      ),
    );
    return true;
  }

  const choices = getInstallerChoices(tool);
  const { install } = await inquirer.prompt([
    {
      type: "list",
      name: "install",
      message: `${tool.pretty} is not installed. Install now?`,
      choices,
    },
  ]);

  if (!install) {
    console.log(
      chalk.yellow(
        "Cancelled. Install the tool manually and rerun the command.",
      ),
    );
    return false;
  }

  console.log(chalk.cyanBright(`> ${install}`));
  const spinner = ora(`Installing ${tool.pretty}…`).start();
  const [command, ...args] = install.split(" ");
  try {
    // From the home folder, so nothing in the project decides what gets installed.
    const result = await run(command, args, os.homedir());
    if (result.failed) throw new Error(result.shortMessage);
    spinner.succeed(`${tool.pretty} installed.`);
    return true;
  } catch (error) {
    spinner.fail(`Install failed. Run manually: ${install}`);
    console.error(chalk.red((error as Error).message));
    return false;
  }
}

interface LaunchOptions {
  dryRun: boolean;
  yolo: boolean;
  config: AiSwitchConfig;
  argv: string[];
}

async function launch(toolKey: ToolKey, options: LaunchOptions) {
  const tool = getToolDefinition(toolKey);
  const passthrough = passthroughArgs(options.argv);
  // The flags in the settings are written for the default tool.
  const defaultFlags =
    toolKey === options.config.defaultTool
      ? (options.config.defaultFlags ?? [])
      : [];
  const yoloFlag = options.yolo ? selectYoloFlag(tool) : undefined;

  if (options.yolo) {
    console.log(
      chalk.bold.red(
        "YOLO mode bypasses approvals and sandboxing. Proceed with caution.",
      ),
    );
    if (!yoloFlag) {
      console.log(
        chalk.yellow(
          `${tool.pretty} does not expose a documented YOLO/skip-permissions flag. Launching without extras.`,
        ),
      );
    }
  }

  const args = [
    ...(yoloFlag ? [yoloFlag] : []),
    ...defaultFlags,
    ...passthrough,
  ];

  const commandString = formatShellCommand(tool.bin, args);
  console.log(chalk.cyanBright(`> ${commandString}`));

  if (options.dryRun) {
    return;
  }

  try {
    const result = await run(tool.bin, args);
    if (result.exitCode === undefined) throw new Error(result.shortMessage);
    process.exit(result.exitCode);
  } catch (error) {
    console.error(
      chalk.red(`Failed to launch ${tool.pretty}: ${(error as Error).message}`),
    );
    process.exit(1);
  }
}

function resolveToolFromInput(
  toolArg: string | undefined,
  config: AiSwitchConfig,
): ToolKey | undefined {
  if (toolArg) {
    const normalized = normalizeToolKey(toolArg);
    if (!normalized) {
      const tools = Object.keys(TOOLS).join(", ");
      const aliases = Object.entries(ALIASES)
        .map(([k, v]) => `${k}=${v}`)
        .join(", ");
      console.error(
        chalk.red(
          `Unknown tool: ${toolArg}\nValid tools: ${tools}\nAliases: ${aliases}`,
        ),
      );
      process.exit(1);
    }
    return normalized;
  }
  if (config.defaultTool) {
    return config.defaultTool;
  }
  return undefined;
}

function requireToolKey(tool?: ToolKey): ToolKey {
  if (!tool) {
    throw new Error("Tool key is required");
  }
  return tool;
}

async function runUseCommand(toolInput: string | undefined, dryRun: boolean) {
  const config = readConfig();
  let toolKey = resolveToolFromInput(toolInput, config);

  if (!toolKey) {
    const { picked } = await inquirer.prompt([
      {
        type: "list",
        name: "picked",
        message: "Pick a tool to launch:",
        choices: (Object.keys(TOOLS) as ToolKey[]).map((key) => {
          const tool = getToolDefinition(key);
          const aliases = getAliasesForTool(key);
          const hint = aliases.length ? ` (${aliases.join(", ")})` : "";
          return { name: `${tool.pretty}${hint}`, value: key };
        }),
      },
    ]);
    toolKey = requireToolKey(normalizeToolKey(picked));
  }

  const ready = await ensureInstalled(toolKey, dryRun);
  if (!ready) {
    if (!dryRun) process.exit(1);
    return;
  }

  await launch(toolKey, { dryRun, yolo: false, config, argv: process.argv });
}

async function runYoloCommand(toolInput: string, dryRun: boolean) {
  const config = readConfig();
  const toolKey = requireToolKey(resolveToolFromInput(toolInput, config));

  const ready = await ensureInstalled(toolKey, dryRun);
  if (!ready) {
    if (!dryRun) process.exit(1);
    return;
  }

  await launch(toolKey, { dryRun, yolo: true, config, argv: process.argv });
}

const ARGS_HINT =
  "Arguments for the tool itself go after --, like this: ai use codex -- --help";

const program = new Command();
program
  .name("ai")
  .description(
    "One CLI to run Codex, Claude Code, Gemini, Aider, Amp, or Qwen (and install if missing).",
  )
  .version(version)
  .option("--dry-run", "Print commands without executing them");

const useCommand = new Command("use")
  .argument("[tool]", "tool name or alias (cc, cx, gm, ad, am, qw)")
  .allowExcessArguments(false)
  .showHelpAfterError(ARGS_HINT)
  .description("Launch a coding agent in the current directory")
  .action(async (toolInput?: string) => {
    const dryRun = Boolean(program.opts<{ dryRun?: boolean }>().dryRun);
    await runUseCommand(toolInput, dryRun);
  });

const yoloCommand = new Command("yolo")
  .argument("<tool>", "tool name or alias (cc, cx, gm, ad, am, qw)")
  .allowExcessArguments(false)
  .showHelpAfterError(ARGS_HINT)
  .description("Launch with the tool's documented skip-approvals flag")
  .action(async (toolInput: string) => {
    const dryRun = Boolean(program.opts<{ dryRun?: boolean }>().dryRun);
    await runYoloCommand(toolInput, dryRun);
  });

program.addCommand(useCommand, { isDefault: true });
program.addCommand(yoloCommand);

program
  .command("doctor")
  .description("Show install status for supported tools")
  .action(async () => {
    for (const key of Object.keys(TOOLS) as ToolKey[]) {
      const tool = getToolDefinition(key);
      const ok = Boolean(await findOnPath(tool.bin));
      const mark = ok ? chalk.green("✔") : chalk.yellow("✖");
      const aliases = getAliasesForTool(key);
      const aliasHint = aliases.length
        ? chalk.dim(` (${aliases.join(", ")})`)
        : "";
      console.log(
        `${mark} ${key.padEnd(7)}${aliasHint.padEnd(8)} -> ${tool.bin}${ok ? "" : " (not found)"}`,
      );
    }
  });

// Everything after -- belongs to the tool, so commander never sees it.
const dash = process.argv.indexOf("--");
program.parseAsync(dash < 0 ? process.argv : process.argv.slice(0, dash));
