# ai-switch

`ai` starts the coding agent you name, in the folder you're in, and offers to install it if you don't have it. It knows Codex, Claude Code, Gemini CLI, Aider, Amp and Qwen Code.

```
$ ai --dry-run yolo cx -- "fix the failing test"
YOLO mode bypasses approvals and sandboxing. Proceed with caution.
> codex --yolo 'fix the failing test'
```

It shows the command before it runs it. With `--dry-run` it stops there, so that's a safe way to try it. If you don't have Codex, it says so in a line of its own first.

## Install

You need Node 20 or newer.

```bash
git clone https://github.com/Abdalla-Eldoumani/ai-switch.git
cd ai-switch
npm install
npm link
```

`npm link` puts `ai` on your PATH. The version on npm is older, and it installs the wrong packages for Qwen and Amp.

## Use

```bash
ai                        # pick one from a list
ai use cc                 # start Claude Code
ai yolo cx                # start Codex with its approvals switched off
ai use claude -- --help   # everything after -- goes to the tool
ai doctor                 # which ones you have
```

After `ai yolo`, the agent stops asking before it changes a file or runs a command. Use it in a container, or in a folder you can afford to lose.

| Name | Short | Installed from | `ai yolo` adds |
|---|---|---|---|
| `codex` | `cx` | npm `@openai/codex` or Homebrew | `--yolo` |
| `claude` | `cc` | npm `@anthropic-ai/claude-code` or Homebrew | `--dangerously-skip-permissions` |
| `gemini` | `gm` | npm `@google/gemini-cli` | `--yolo` |
| `aider` | `ad` | pip `aider-chat` or Homebrew | `--yes-always` |
| `amp` | `am` | npm `@ampcode/cli` | `--dangerously-allow-all` |
| `qwen` | `qw` | npm `@qwen-code/qwen-code` | `--yolo` |

Homebrew is only offered on a Mac. Gemini CLI needs a paid API key or a company's Code Assist licence now, because Google [moved personal accounts to Antigravity CLI](https://developers.googleblog.com/an-important-update-transitioning-gemini-cli-to-antigravity-cli/) in June 2026.

## Your defaults

Put a file called `.ai-switch.json` in your home folder.

```json
{
  "defaultTool": "cx",
  "defaultFlags": ["--search"]
}
```

Now `ai` by itself starts Codex with `--search`. The flags only go to the default tool, so `ai use cc` starts Claude Code without them.

## What it can touch on your machine

It installs a package when you pick one from its list, and it starts programs as you. It does nothing else.

The packages and flags are fixed in [src/core.ts](src/core.ts). The folder you're in can't add to them or pick between them. A `.ai-switch.json` that came with a cloned repo is ignored, with a line that says so, and a program in that folder is never started, even if it's called `claude`.

`npm test` asks npm, PyPI and Homebrew who owns each package, and fails if it isn't the company or project in the table.

## What it doesn't do yet

- This version hasn't been run on Windows.
- It doesn't update a tool you already have.
- It can't tell whether you're signed in to one.

MIT licensed.
