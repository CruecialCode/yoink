#!/bin/sh
# Install Yoink for every agent host on this machine: a git clone at ~/.yoink/repo, linked into
# each host's skills folder as "yoink". Safe to run again. It only ever creates, replaces or
# removes symlinks; a real file or folder is never touched.
#
#   sh install.sh [--dry-run] [--uninstall] [--dir <skills dir>]...
#
# YOINK_HOME (default ~/.yoink), YOINK_REPO (the source to clone), YOINK_SKILL_DIRS (more skills
# folders, colon-separated).

set -eu

DEFAULT_REPO='https://github.com/CruecialCode/yoink.git'
DEFAULT_GH='CruecialCode/yoink'
HOST_HOMES='.agents .claude .codex .cursor .claude-cliproxy .codex-cliproxy'
NL='
'

usage() {
  echo 'usage: sh install.sh [--dry-run] [--uninstall] [--dir <skills dir>]...'
}

say() {
  printf '%s\n' "$*"
}

# Display form of a path: ~ for the home folder.
pretty() {
  case $1 in
    "$HOME"/*) printf '~/%s' "${1#"$HOME"/}" ;;
    *) printf '%s' "$1" ;;
  esac
}

# Never show credentials that might sit in a URL (https://user:token@host/...).
strip_url() {
  printf '%s' "$1" | sed 's#://[^/@]*@#://#'
}

# The physical path of a folder, or empty when it does not resolve.
physical() {
  (cd "$1" 2>/dev/null && pwd -P) || true
}

main() {
  dry=0
  uninstall=0
  extra=''
  while [ $# -gt 0 ]; do
    case $1 in
      --dry-run) dry=1 ;;
      --uninstall) uninstall=1 ;;
      --dir)
        [ $# -ge 2 ] || { usage >&2; exit 2; }
        extra="$extra$2$NL"
        shift
        ;;
      --dir=*) extra="$extra${1#--dir=}$NL" ;;
      -h|--help) usage; exit 0 ;;
      *) say "install.sh: unknown argument: $1" >&2; usage >&2; exit 2 ;;
    esac
    shift
  done

  : "${HOME:?install.sh: HOME is not set}"
  yoink_home=${YOINK_HOME:-$HOME/.yoink}
  case $yoink_home in
    /*) ;;
    *) yoink_home=$PWD/$yoink_home ;;
  esac
  clone=$yoink_home/repo
  source=${YOINK_REPO:-$DEFAULT_REPO}

  if [ "$uninstall" -eq 0 ]; then
    require
  fi

  [ "$dry" -eq 1 ] && say 'Dry run: nothing will be changed.'

  if [ "$uninstall" -eq 0 ]; then
    ensure_clone
  fi

  folders=$(skills_folders)
  clone_real=$(physical "$clone")
  [ -n "$clone_real" ] || clone_real=$clone

  table=''
  skipped=''
  old_ifs=$IFS
  set -f
  IFS=$NL
  for folder in $folders; do
    IFS=$old_ifs
    if [ "$uninstall" -eq 1 ]; then
      result=$(unlink_one "$folder")
    else
      result=$(link_one "$folder")
    fi
    table="$table$(pretty "$folder")	$result$NL"
    case $result in
      skipped*) skipped="$skipped $(pretty "$folder/yoink")" ;;
    esac
    IFS=$NL
  done
  IFS=$old_ifs
  set +f

  say ''
  if [ -z "$table" ]; then
    say 'No skills folders found: none of ~/.agents ~/.claude ~/.codex ~/.cursor ~/.claude-cliproxy ~/.codex-cliproxy exists.'
    say 'Pass one with --dir <skills dir>.'
  else
    printf 'Skills folder\tResult\n%s' "$table" | awk -F '\t' '
      { f[NR] = $1; r[NR] = $2; if (length($1) > w) w = length($1) }
      END { for (i = 1; i <= NR; i++) printf "%-" w "s  %s\n", f[i], r[i] }'
  fi
  say ''
  if [ "$uninstall" -eq 1 ]; then
    say "The clone is left at $(pretty "$clone"). Remove it yourself if you want it gone."
  else
    say "Installed: yoink $(installed_stamp) at $(pretty "$clone")"
    say 'Auto-update: each use runs scripts/yoink-update (git pull --ff-only, 10 s limit).'
  fi
  if [ -n "$skipped" ]; then
    say "Skipped, not a symlink, left untouched:$skipped"
  fi
}

require() {
  missing=''
  command -v git >/dev/null 2>&1 || missing="$missing git"
  if command -v node >/dev/null 2>&1; then
    if ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 18 ? 0 : 1)' 2>/dev/null; then
      missing="$missing node-18-or-later(found $(node --version 2>/dev/null || echo '?'))"
    fi
  else
    missing="$missing node(18 or later)"
  fi
  if [ -n "$missing" ]; then
    say "install.sh: missing:$missing" >&2
    exit 1
  fi
}

is_checkout() {
  [ -e "$1/.git" ] && [ "$(git -C "$1" rev-parse --show-toplevel 2>/dev/null)" = "$(physical "$1")" ]
}

ensure_clone() {
  if [ ! -e "$clone" ] && [ ! -L "$clone" ]; then
    if [ "$source" = "$DEFAULT_REPO" ] && command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then
      if [ "$dry" -eq 1 ]; then
        say "Would clone $DEFAULT_GH into $(pretty "$clone") with gh."
        return
      fi
      say "Cloning $DEFAULT_GH into $(pretty "$clone") with gh..."
      mkdir -p "$yoink_home"
      if ! gh repo clone "$DEFAULT_GH" "$clone" -- --quiet; then
        say "install.sh: gh repo clone failed; nothing was linked." >&2
        exit 1
      fi
    else
      if [ "$dry" -eq 1 ]; then
        say "Would clone $(strip_url "$source") into $(pretty "$clone")."
        return
      fi
      say "Cloning $(strip_url "$source") into $(pretty "$clone")..."
      mkdir -p "$yoink_home"
      if ! GIT_TERMINAL_PROMPT=0 git clone --quiet -- "$source" "$clone"; then
        say "install.sh: git clone failed; nothing was linked." >&2
        exit 1
      fi
    fi
    return
  fi
  if ! is_checkout "$clone"; then
    say "install.sh: $(pretty "$clone") exists and is not a git checkout. Left it alone; move it away to install." >&2
    exit 1
  fi
  if [ "$dry" -eq 1 ]; then
    say "Would update $(pretty "$clone") with scripts/yoink-update --force."
    return
  fi
  if [ -f "$clone/scripts/yoink-update" ]; then
    sh "$clone/scripts/yoink-update" --force || true
  else
    say "$(pretty "$clone") has no scripts/yoink-update; not updating it."
  fi
}

# One folder per line: the default host folders whose home exists, then --dir, then
# YOINK_SKILL_DIRS, without repeats.
skills_folders() {
  all=''
  for h in $HOST_HOMES; do
    if [ -d "$HOME/$h" ]; then
      all="$all$HOME/$h/skills$NL"
    fi
  done
  all="$all$extra"
  if [ -n "${YOINK_SKILL_DIRS:-}" ]; then
    all="$all$(printf '%s' "$YOINK_SKILL_DIRS" | tr ':' '\n')$NL"
  fi
  printf '%s' "$all" | awk 'NF && !seen[$0]++'
}

points_at_clone() {
  [ -L "$1" ] || return 1
  [ "$(readlink "$1")" = "$clone" ] && return 0
  target_real=$(physical "$1")
  [ -n "$target_real" ] && [ "$target_real" = "$clone_real" ]
}

link_one() {
  folder=$1
  link=$folder/yoink
  if [ -e "$folder" ] && [ ! -d "$folder" ]; then
    echo 'skipped: the skills folder is a file'
    return
  fi
  folder_real=$(physical "$folder")
  case $folder_real/ in
    "$clone_real"/*)
      echo 'skipped: inside the clone'
      return
      ;;
  esac
  if [ -L "$link" ]; then
    if points_at_clone "$link"; then
      echo 'ok'
      return
    fi
    was=$(readlink "$link")
    if [ "$dry" -eq 1 ]; then
      echo "would replace (points to $was)"
      return
    fi
    rm -f "$link"
    ln -s "$clone" "$link"
    echo "replaced (was $was)"
    return
  fi
  if [ -e "$link" ]; then
    echo 'skipped: not a symlink'
    return
  fi
  if [ "$dry" -eq 1 ]; then
    echo 'would link'
    return
  fi
  mkdir -p "$folder"
  ln -s "$clone" "$link"
  echo 'linked'
}

unlink_one() {
  link=$1/yoink
  if [ -L "$link" ]; then
    if points_at_clone "$link"; then
      if [ "$dry" -eq 1 ]; then
        echo 'would remove'
        return
      fi
      rm -f "$link"
      echo 'removed'
      return
    fi
    echo "left: a symlink to $(readlink "$link")"
    return
  fi
  if [ -e "$link" ]; then
    echo 'skipped: not a symlink'
    return
  fi
  echo 'absent'
}

installed_stamp() {
  if [ ! -f "$clone/scripts/lib/version.mjs" ]; then
    echo '(not installed yet)'
    return
  fi
  node --input-type=module -e '
    const { pathToFileURL } = await import("node:url");
    const m = await import(pathToFileURL(process.argv[1]).href);
    console.log(m.stamp(m.yoinkVersion(process.argv[2])));
  ' "$clone/scripts/lib/version.mjs" "$clone" 2>/dev/null || echo '(unknown)'
}

main "$@"
