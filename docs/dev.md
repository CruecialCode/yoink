# Changing Yoink

Start with the smallest case where a builder could do the wrong thing and still get a pass.
Make that case fail, then run the same check on a known match. Keep the original evidence
and user decisions available for review.

For changes to the [portable instructions](../skills/yoink/method.md), use the [skill lab](../lab/). Compare the result on a fresh case and try removing guidance before shipping more.

## Find the owner of a fact

- [The skill](../SKILL.md) describes what the person wants back.
  [The command guide](../references/cli.md) and [file formats](../references/formats.md)
  describe the public interface.
- [Stages](../scripts/lib/stages.mjs) lists build milestones and outputs.
  [Run resolution](../scripts/lib/run.mjs) owns paths and target defaults.
- [Safety](../references/safety.md) applies before an action. Use the existing
  [gate and log](../scripts/lib/safety.mjs). Keep raw data private and credentials out of output.
- [Ledger verification](../scripts/commands/ledger.mjs) decides which matches still have
  evidence. Score the verified rows. [The rubric](../rubric/rubric.yaml) sets thresholds.
  [Model families](../scripts/lib/family.mjs) establishes reviewer independence.

## Make the change

Use Node 18+ built-ins and ES modules. No npm dependencies, no install step, no network at import.
Import shipped code directly. Check external tools when needed and report what was skipped. Run
subprocesses with argument arrays (no shell string interpolation of user input; paths with spaces
must work). Use [versioned writes](../scripts/lib/fsx.mjs) for run outputs.

[The dispatcher](../scripts/yoink.mjs) discovers files in `scripts/commands/`. A command
exports `usage` and a default `run(ctx)`. Use `parseArgs`, throw `YoinkError` for bad input,
and use `emit` so `--json` returns one value. See [status](../scripts/commands/status.mjs).

## Verify it

Exercise the actual command on private disposable inputs, including a path with spaces.
Cover an interrupted or failed operation when it could damage existing work. Keep the test suite
small and fast: guard secrets, safety, the CLI and core contracts without adding snapshot or UI
tests, duplicate browser launches or tests for prose docs (design quality is judged by the rubric).
Run `node --test tests/` once before a merge and `node scripts/yoink.mjs check-secrets`. Check
untracked files explicitly before sharing. Report the observed result and any checks that could
not run.

## Ship the portable skill

The public project is [yoink-skills](https://github.com/CruecialCode/yoink-skills). Review the diff there. Copy changed portable files individually. The [release README](../release/README.md) and [starter](../release/START.txt) belong at its root. A private checkout can have extra instruments in the same folders. Never export the whole tree.

The linked private checkout has one entry named `yoink`, at the root. Use `skills/yoink/method.md` for its portable instructions. In the public repo that exact file is `skills/yoink/SKILL.md`. Keep the private launcher's update and permission checks here. The private installer translates the filename for local tests. Check the public installer and lab against the public paths before release.

In the public checkout, run the checks below against the proposed commit. Use a new output directory. The ZIP contains the installer and the portable skills. Proofs, studies and the lab stay out of the download.

```sh
node --test --test-concurrency=1 release-tests/*.test.mjs
python3 -m unittest discover -s lab
python3 lab/report.py
python3 lab/follow.py
out=$(mktemp -d)
git archive --format=zip --prefix=yoink-skills/ --output="$out/yoink-skills.zip" HEAD LICENSE START.txt install.mjs skills
unzip -q "$out/yoink-skills.zip" -d "$out"
mkdir "$out/trial"
node "$out/yoink-skills/install.mjs" codex "$out/trial" --core
node "$out/yoink-skills/install.mjs" codex "$out/trial" --core --apply
node "$out/yoink-skills/install.mjs" codex "$out/trial" --apply
```

Try an upgrade with a copy of the previous ZIP and a local edit. The installer should stop and name the changed folders. Follow the public upgrade guide and check the backup. After publishing, download the asset through the latest link and compare its bytes. Verify the installer from an empty project too.
