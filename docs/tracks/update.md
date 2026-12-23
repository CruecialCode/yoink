# Track: update

You own `scripts/lib/version.mjs`, the commands `update` and `version`, the wrapper
`scripts/yoink-update`, the installer `scripts/install.sh`, and their tests. You may also edit
`scripts/commands/detect.mjs` (its original track is finished) for the one change described
below. Behaviour: [cli.md](../../references/cli.md) (update, version, install),
[formats.md](../../references/formats.md) (the stage report's `Yoink:` field,
`instruments.json`). Layout and rules: [dev.md](../dev.md).

## Why this exists

The owner keeps refining the skill in a private GitHub repository, and every agent host must load
the latest version without anyone remembering to update it. So the installed skill is a git clone
at `~/.yoink/repo`, linked into each host's skills folder, and the first step of every use is a
fast, harmless self-update. Because this code then drives real apps, the update must be boring:
fast-forward only, from the clone's own `origin`, never blocking, never surprising, and always
saying exactly which commit is running.

## version.mjs

`yoinkVersion()` returns
`{version, sha, short, date, dirty, branch, origin, path, git}`: `version` from `package.json`;
the rest from git in the skill folder (`git: false` and nulls when it is not a checkout, as when
installed with `npx skills add`). `origin` has any credentials stripped from the URL
(`https://user:token@host/…` becomes `https://host/…`). `stamp()` returns the one-line form used
in reports: `0.1.0 a1b2c3d 2026-12-10` (or `0.1.0 no-git`), with `+dirty` appended when tracked
files are modified. Every git call here has a 5 second limit and runs with
`GIT_TERMINAL_PROMPT=0`; a failure yields nulls, never a throw.

## update

`Y update [--force] [--quiet] [--json]`, and `scripts/yoink-update` which is a three-line `sh`
wrapper that runs it (`exec node "$(dirname "$0")/yoink.mjs" update "$@"`), executable.

It **always exits 0** unless `--strict` is given: an update that cannot happen must never stop a
run. In order:

1. `YOINK_NO_UPDATE=1`: print `yoink <stamp>: auto-update off (YOINK_NO_UPDATE)` and stop.
2. Not a git checkout: print the stamp and "not a git checkout: no auto-update (installed copy)".
3. Checked recently: if the file `<git dir>/yoink-last-update` is younger than 10 minutes and
   `--force` is absent, print the stamp and "checked <n> min ago" and stop.
4. Tracked files modified (`git status --porcelain --untracked-files=no` non-empty): print the
   stamp and "local changes: not updating", list up to five paths, stop.
5. Otherwise `git -C <skill dir> pull --ff-only --no-rebase` with `GIT_TERMINAL_PROMPT=0`,
   `GIT_ASKPASS=echo`, and a hard limit of 10 seconds (`YOINK_UPDATE_TIMEOUT_MS` overrides it for
   tests). On timeout kill the process group and print "offline or slow: staying on <stamp>". On
   any other failure (not fast-forwardable, no upstream, auth) print one line with git's last
   stderr line, credentials stripped, and stay.
6. Write the timestamp file whenever a pull was attempted.
7. Report. Unchanged: `yoink <stamp>: up to date (origin <url>)`. Changed: the old and new short
   sha, the new date, the number of commits and their subjects (up to 10), the files changed
   grouped as `SKILL.md`, `references/`, `scripts/`, `catalog/`, `rubric/`, `templates/`, other.
   If `SKILL.md` or anything under `references/` changed, end with the exact line
   `RE-READ SKILL.md: it changed in this update.` so the calling agent re-reads it. If
   `$YOINK_RUN` points at a run whose stage reports carry a different sha, add
   `This run was started on <old short>; later stages will record <new short>.`

Never run anything from the pulled tree as part of updating: no install scripts, no hooks of our
own. The pull is the whole update. `--json` prints
`{before, after, updated, reason, commits, changed, reread}`.

## version

`Y version [--json]`: `yoink <version> (<short>, <date>)`, then lines for `path`, `origin`,
`branch`, `dirty`, and `auto-update: on | off (<reason>)` where the reason is one of: not a git
checkout, `YOINK_NO_UPDATE`, local changes.

## detect

Add a `yoink` block to `instruments.json`: `{"version", "sha", "date", "dirty"}` from
`yoinkVersion()`. Keep the rule that the file is only rewritten when something besides the
timestamp changed.

## install.sh

POSIX `sh`, no bashisms, `set -eu`, idempotent, safe to run twice and safe to run by an agent.
Usage: `sh install.sh [--dry-run] [--uninstall] [--dir <skills dir>]...`.

- Requires `git` and `node` 18 or later; says which is missing and exits 1.
- The clone lives at `${YOINK_HOME:-$HOME/.yoink}/repo`. The source is `${YOINK_REPO:-https://github.com/CruecialCode/yoink.git}`.
  - Absent: clone it. If `gh` is installed and `gh auth status` succeeds and the source is the
    default, use `gh repo clone CruecialCode/yoink <dir>`; otherwise `git clone <source> <dir>`.
    Never put a token in a URL, a file or the output.
  - Present and a git checkout: run `scripts/yoink-update --force` inside it.
  - Present and not a git checkout: stop with exit 1 and say so. Never delete it.
- Then link the clone into each skills folder as `yoink`. Default folders, each used only when its
  parent home exists: `~/.agents/skills`, `~/.claude/skills`, `~/.codex/skills`, `~/.cursor/skills`,
  `~/.claude-cliproxy/skills`, `~/.codex-cliproxy/skills`; plus any `--dir` and any in the
  colon-separated `YOINK_SKILL_DIRS`. For each:
  - nothing there: create the skills folder if needed and `ln -s <clone> <folder>/yoink`;
  - a symlink already pointing at the clone: leave it, report "ok";
  - a symlink pointing elsewhere: replace it, report what it pointed to;
  - **anything that is not a symlink (a real folder or file): never touch it.** Report "skipped:
    not a symlink" and continue; the script's exit code is still 0, with a final line listing
    what was skipped.
- `--dry-run` prints what would happen and changes nothing. `--uninstall` removes only symlinks
  that point at the clone, and leaves the clone itself.
- Ends with a table of folder and result, the installed stamp, and the line
  `Auto-update: each use runs scripts/yoink-update (git pull --ff-only, 10 s limit).`

## Tests

Every test runs in temp folders with `HOME`, `YOINK_HOME` and `YOINK_REPO` pointed at them, and git
run with global and system config disabled (see `tests/_helpers.mjs`). **No test may touch the
real home folder, the real `~/.yoink`, any real skills folder, or the network.** The "remote" is a
bare repository in a temp folder.

Cover, for `update`: up to date; one new commit fast-forwards and reports its subject; a change to
`SKILL.md` prints the re-read line and a change to an unrelated file does not; modified tracked
file means no pull; an untracked file does not block; diverged history stays put and exits 0; a
remote that does not exist stays put and exits 0; a remote that never answers is cut off by the
limit (a local TCP server that accepts and says nothing, with `YOINK_UPDATE_TIMEOUT_MS=500` and an
`http://127.0.0.1:<port>/` origin) and leaves no git process behind; the 10 minute cache and
`--force`; `YOINK_NO_UPDATE`; not a git checkout; credentials stripped from a printed origin;
`--strict` exiting 1 on failure. For `version`: both forms, in and out of a checkout. For
`detect`: the `yoink` block. For `install.sh` (run with `sh`): fresh install creating the clone
and the links only under existing homes; a second run changing nothing; a stale symlink replaced;
a real folder named `yoink` left untouched and reported; `--dry-run` changing nothing;
`--uninstall` removing only our links; a `--dir` with a space in its path. Run `sh -n` on the
script and, if `shellcheck` is installed, that too.
