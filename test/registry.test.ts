import { describe, expect, it, vi } from "vitest";
import { TOOLS } from "../src/core.js";

vi.setConfig({ testTimeout: 30_000 });

interface Listing {
  pages: string;
  people: string[];
  commands?: string[];
  retired: boolean;
}

// Who has to own each package. A new installer fails until it has a line here.
// Anyone can write any repository into a package, so where the vendor publishes
// from its own addresses, one of those has to be on the maintainers list too.
const OWNERS: Record<string, { page: string; people?: RegExp }> = {
  "npm @openai/codex": { page: "github.com/openai/codex", people: /@openai\.com$/ },
  "npm @anthropic-ai/claude-code": { page: "github.com/anthropics/claude-code", people: /@anthropic\.com$/ },
  "npm @google/gemini-cli": { page: "github.com/google-gemini/gemini-cli", people: /@google\.com$/ },
  "npm @ampcode/cli": { page: "ampcode.com", people: /@ampcode\.com$/ },
  "npm @qwen-code/qwen-code": { page: "github.com/QwenLM/qwen-code" },
  "pip aider-chat": { page: "github.com/Aider-AI/aider" },
  "brew codex": { page: "github.com/openai/codex" },
  "brew claude-code": { page: "claude.com/product/claude-code" },
  "brew aider": { page: "aider.chat" },
};

async function getJson(url: string) {
  const reply = await fetch(url);
  if (!reply.ok) throw new Error(`${url} answered ${reply.status}`);
  return reply.json();
}

async function lookUp(manager: string, name: string, cask: boolean): Promise<Listing> {
  if (manager === "npm") {
    const p = await getJson(`https://registry.npmjs.org/${name}/latest`);
    return {
      pages: `${p.homepage} ${p.repository?.url}`,
      people: p.maintainers.map((m: { email: string }) => m.email),
      commands: Object.keys(p.bin),
      retired: Boolean(p.deprecated),
    };
  }
  if (manager === "pip") {
    const { info } = await getJson(`https://pypi.org/pypi/${name}/json`);
    return { pages: JSON.stringify(info.project_urls), people: [], retired: info.yanked };
  }
  const entry = await getJson(
    `https://formulae.brew.sh/api/${cask ? "cask" : "formula"}/${name}.json`,
  );
  return { pages: entry.homepage, people: [], retired: entry.deprecated || entry.disabled };
}

const installers = Object.values(TOOLS).flatMap((tool) =>
  tool.installers.map(({ cmd }) => ({ cmd, bin: tool.bin })),
);

const online = await fetch("https://registry.npmjs.org/-/ping").then(
  (reply) => reply.ok,
  () => false,
);
if (!online) console.warn("No network, so nobody checked who owns the packages.");

describe("the packages it offers to install", () => {
  it.each(installers)("$cmd names a package somebody looked up", ({ cmd }) => {
    const [manager, name] = [cmd.split(" ")[0], cmd.split(" ").at(-1)];
    expect(OWNERS).toHaveProperty([`${manager} ${name}`]);
    // Only the vendor can publish inside its scope. A bare name goes to whoever took it first.
    if (manager === "npm") expect(name).toMatch(/^@/);
  });

  it.runIf(online).each(installers)("$cmd is the vendor's own, and not retired", async ({ cmd, bin }) => {
    const words = cmd.split(" ");
    const owner = OWNERS[`${words[0]} ${words.at(-1)}`];
    const found = await lookUp(words[0], words.at(-1)!, words.includes("--cask"));
    expect(found.pages.toLowerCase()).toContain(owner.page.toLowerCase());
    expect(found.retired).toBe(false);
    if (owner.people) expect(found.people.join("\n")).toMatch(new RegExp(owner.people, "m"));
    if (found.commands) expect(found.commands).toContain(bin);
  });
});
