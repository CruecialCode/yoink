# Stage 0: Intake

Decide what is being cloned, what may be touched, and which tools exist, before anything is
touched. Every later stage reads the answers, so mistakes here (a missing account, a mutation
allowed by accident) are the most expensive ones to fix later.

Throughout these guides, `Y` means `node scripts/yoink.mjs` (or `node ~/.yoink/repo/scripts/yoink.mjs`
for an installed copy). `Y help` lists every command.

## Inputs

- The target: a URL, an app path, public repositories, or screenshots of a mobile app.
- The user, for what cannot be found out alone: accounts, what may be changed, how far the run goes.

## Commands

```bash
Y init <slug> --name "<Product>" --kind web|electron|native-mac|mobile --url <url> [--app /Applications/X.app]
export YOINK_RUN="$PWD/runs/<slug>"
Y detect                  # which instruments exist: Chrome, REA, cua-driver, ffmpeg, gh
Y report 0                # starts reports/stage-0.md with the version and instruments table
Y check --stage 0
```

By hand: fill `target.yaml` with the user, asking only what cannot be found out.

## What target.yaml settles

| Question | Field | Default |
|---|---|---|
| Every surface: marketing site, app, docs, app path, repos | `urls`, `app`, `repos` | none |
| Which accounts exist, and whether each is `none`, `scratch` or `real` | `accounts` | logged out |
| What may be changed, per action class and account | `safety.mutations`, `safety.allow` | `deny` |
| What we intend to change later (name, brand, backend) | `intent` | `[]` |
| Private educational clone, or public | `use` | `private` |
| Build the clone, or stop at the spec and plan | `clone.build` | `true` |
| How deep each stage goes | `depth` | `full` |

The kind decides the main instruments: `web` uses `Y measure` and `Y drive`; `electron` adds
`Y asar` and cua-driver; `native-mac` uses REA's native analysis and cua-driver; `mobile` uses
device screenshots and recordings. A product with several surfaces takes the kind of its main
one and lists every URL.

When `clone.build` is `false`, nothing later asks for a scaffold or a running clone, and the run
ends with the spec review in [stage 7](07-spec-and-ghost.md).

## Outputs

| File | Holds |
|---|---|
| `target.yaml` | The target, its surfaces, accounts, safety rules, intent and depth |
| `instruments.json` | Which instruments were found, with versions, and what replaces any missing one |
| `reports/stage-0.md` | Found, measured, instruments, unknowns, next |

The run folder ignores itself in git: captures can hold secrets, and nothing leaves it except
through `Y promote`, which scrubs and re-checks.

## Pass criteria

- `target.yaml` loads and validates.
- `instruments.json` exists, and the report says what replaces each missing instrument.
- A stage set to `skip` still has a report line saying why.
- `reports/stage-0.md` has all five sections and its instruments table.
- `Y check --stage 0` passes.

Full contract: [references/stage-0-intake.md](../../references/stage-0-intake.md)
