# Install or repair Yoink

Choose one installer from the destination project. Check for a conflicting skill called `yoink` first. Preserve local edits and unrelated skills. A host restart may be required before the list refreshes.

## Offline with edit protection

For a project using Codex or Claude Code, download the [skills ZIP](https://github.com/CruecialCode/yoink-skills/releases/latest/download/yoink-skills.zip) and extract it into a fresh directory. Review the included skills and installer. From the archive root, substitute the existing project path. Use Node 22 or newer.

```sh
node install.mjs codex "/path/to/project"
node install.mjs codex "/path/to/project" --apply
```

Use `claude-code` for Claude Code. The first command previews. The second copies missing folders and runs the **installed** drawer exercise. Add `--core` to both commands to install only `yoink`. Omit it later to add the other eleven. An edited, extra, partially installed or linked skill folder blocks the batch before copying. If you are replacing an older version, follow [Upgrade](#upgrade). Otherwise leave the existing copy in place and use the extracted skill directly. This copier does no networking and registers no global paths. Use the full release ZIP, not a downloaded sound, motion or color example.

## Upgrade

Save local changes first. For a package manager, repeat the install with the same host, scope and skill selection. Check the paths it proposes before confirming. For a manual or offline copy, preview the new release. In the chosen project’s skills folder, move only the older Yoink folders that differ into a fresh backup **outside** the skills directory. Leave linked folders to the tool that owns them. Run the preview again, then apply. Compare the backup and bring back any edits you still need. A fresh session should see one copy.

Version 2 follows the requested result. To get a separate reusable skill alongside a replica, ask for both.

## With npm

```sh
npx skills add CruecialCode/yoink-skills --skill '*'
```

Follow the prompts for the host and scope. Check the destination for edits before invoking an installer that can replace files. For a requested project install with a known host, pass `--agent codex -y`, `--agent claude-code -y` or the chosen host's actual identifier. Select only `--skill yoink-setup` for a diagnostic install. Avoid `--all` here because that also selects all hosts.

## With a GitHub CLI that has the skill command

```sh
gh skill install CruecialCode/yoink-skills --all --agent codex
```

Use `--pin v2.0.0` for this release or a reviewed commit to fix the version. Use `--dir` with an empty local folder for a trial outside any host. Use the same installer to update the chosen copy.

## Without a package manager

Use a reviewed [release](https://github.com/CruecialCode/yoink-skills/releases). Copy each desired directory inside `skills/` intact to the host's project skills folder. Keep `SKILL.md` with its supporting files. For Codex the project location is `.agents/skills/`. For Claude Code use `.claude/skills/`. If no skill loader exists, ask the agent to open `skills/yoink/SKILL.md` from the extracted checkout and follow it.

## Diagnose from the user's seat

1. Locate the installed `SKILL.md` in the intended project. Check the exact name in its header and whether another copy shadows it. If two versions differ, identify the one the host actually loaded.
2. Try “Use yoink to run the drawer example.” Check the filename of the command the host runs. A directory listing proves files exist. The host invoking the right file proves discovery.
3. If an optional utility fails, run `node --version` inside the host's shell. For a browser check use the installed `yoink-ui/scripts/bridge.mjs` with a desktop Chromium browser. A custom executable can be selected with `CHROME_PATH`. For audio or video, test an actual local decode. Preserve an existing working configuration.
4. If the host can't load the skill, continue from the checkout when available. Tell the user exactly which layer passed and what still requires a restart, install or permission.
