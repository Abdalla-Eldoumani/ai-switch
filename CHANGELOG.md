# Changelog

## 0.3.0

- Qwen Code installs from `@qwen-code/qwen-code` and Amp from `@ampcode/cli`. 0.2.0 offered `qwen-code`, which is somebody else's package, and `@anthropic-ai/amp`, which doesn't exist.
- Settings come from `.ai-switch.json` in your home folder. The one in the folder you're in is ignored, because it could switch an agent's approvals off for whoever cloned the repo. Move yours if you had one.
- Tools and installers are started without a shell, and a program in the current folder is never used.
- `ai yolo gm` passes `--yolo`, and `ai yolo ad` passes `--yes-always`.
- The default flags only go to the default tool.
- Everything after `--` goes to the tool, even `--version`. A word before it that isn't a tool gets the list of tools.
- The command it prints can be pasted into a shell when an argument has a quote in it.
- Homebrew installs Codex as a cask, and isn't offered for Gemini CLI anymore.
- Needs Node 20.
