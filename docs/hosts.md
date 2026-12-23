# Hosts: where each agent loads Yoink from

Yoink is a plain Agent Skill: a folder with `SKILL.md` (frontmatter `name`, `description`),
`references/`, `scripts/` and `templates/`. The private CLI uses Node 18+. The portable tools use Node 22+. On the current LTS lines, the Ghost study check needs Node 20.19+ or 22.12+ and a Ghost executable on PATH. See [quick start](../README.md#quick-start) for the pinned command. Anything
below that was inferred rather than read from a host's own code or docs is marked.

## Install

The installed skill is a git clone at `~/.yoink/repo`, and each host's skills folder holds a
symlink named `yoink` that points at it. One clone, so one update reaches every host:

```bash
gh repo clone CruecialCode/yoink ~/.yoink/repo && sh ~/.yoink/repo/scripts/install.sh
```

`install.sh` links the clone into each of these folders whose home exists: `~/.agents/skills`,
`~/.claude/skills`, `~/.codex/skills`, `~/.cursor/skills`, and the proxy homes
`~/.claude-cliproxy/skills` and `~/.codex-cliproxy/skills` used when a host runs Claude Code or
Codex with its own config folder.
It replaces only symlinks and never touches a real folder: where a copy of the skill already sits
as a folder, it says so and leaves it, and that host keeps loading the old copy until someone
removes it.

More folders: `--dir <folder>` (repeatable) or `YOINK_SKILL_DIRS`. Preview with `--dry-run`;
remove the links (never the clone) with `--uninstall`.

**Auto-update.** The installed `SKILL.md` runs `scripts/yoink-update` (at most once every 10 minutes
unless `--force`): `git pull --ff-only` in the clone, with the fetch held to 10 seconds, skipped
when tracked files are modified, never failing the run. It prints the commit in use and tells the
agent to re-read the entry point and its linked instructions after a change. Each stage report records that commit.
`npx skills add CruecialCode/yoink` installs a copy instead, which does not update.

## Check discovery

A host that searches nested folders should see one skill called `yoink` and the eleven named companions. The [entry point](../SKILL.md) loads [the portable method](../skills/yoink/method.md) and adds private update and product instructions. The public installer puts the same method at the top of its own skill. Keep studies in the project where you do the work. A host that scans the installation recursively can also pick up skills saved in a run folder, even if Git ignores them. If both installations are visible in one project, use just one there.

## Per host

| Host | Loads skills from | Notes |
|---|---|---|
| Claude Code | `~/.claude/skills/<name>/SKILL.md`, and `.claude/skills` in the project | Agent Skills format. A host that sets `CLAUDE_CONFIG_DIR` reads `<that folder>/skills` instead |
| Codex | `~/.codex/skills/<name>/` | Agent Skills format. A host that sets `CODEX_HOME` reads `<that folder>/skills` instead. Whether Codex also reads `~/.agents/skills` directly was not verified |
| Cursor | `~/.cursor/skills/<name>/` | Agent Skills format; covered by `install.sh` when `~/.cursor` exists |
| T3 Code | No skills folder of its own: each provider runs with its own home | So the skill must be linked into the home each provider uses; `install.sh` covers the default and proxy homes. That T3 passes the home as `CLAUDE_CONFIG_DIR` and `CODEX_HOME` is inferred |
| Antigravity | `~/.agents/skills/<name>/` (inferred; pass `--dir` if configured with a custom skills directory) | Exact default skills path for standalone Antigravity installs was not read from its source; `~/.agents/skills` is linked by `install.sh`, and `--dir <folder>` covers any host-specific config directory |
| Other harnesses | Many list skills from `~/.agents/skills`, plus the Claude Code and Codex folders | `~/.agents/skills/yoink` makes it listed; the agent must also be able to run `node` on the clone |
| Executor | Does not read skill folders from disk. Skills are files inside a deployed Executor app, served by its MCP `skills` tool | Publish an app that ships `skills/yoink/` (the whole folder: `SKILL.md` plus its text resources), or point a GitHub skills source at this repository. The scripts still have to exist on the machine that runs them: an Executor-hosted agent needs a checkout of this repo and Node, and `Y` pointed at it |
| Remote agents without the clone | A bot or agent that reaches the machine through a shell | Run `install.sh` on the machine that has the clone and read `~/.yoink/repo/SKILL.md` there; run `Y` there too |

## Starting a judge from another family

Stages 4, 7 (spec review) and 8 need a judge from a different model family than the model doing
the work.

- **T3 Code:** start a child thread on another provider, or use the host's delegate tool with a
  provider and model.
- **Claude Code or Codex alone:** run the other CLI non-interactively with the filled
  `templates/judge-prompt.md`.
- **The usual judge is out of quota:** use any other family. The rule is "different from the
  model whose work is judged", decided by `scripts/lib/family.mjs` (anthropic, openai, google,
  xai and so on), and "a fresh session": never a thread that advised on, designed or built the
  thing being judged.
- **No second family available:** leave judged rows `built` and say so. Do not self-certify.

## Using the scripts

`Y` is `node <skill folder>/scripts/yoink.mjs`. A host that copies only `SKILL.md` (and not the
folder) cannot run it: install the whole folder. Runs are created under `runs/` in the current
project and ignore themselves in git.
