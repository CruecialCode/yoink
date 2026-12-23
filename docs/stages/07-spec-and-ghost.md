# Stage 7: Spec, plan, idealization and the `.ghost/` package

All the evidence becomes something a builder can work from and a checker can verify: the parity
ledger, the list of intended improvements, the build plan, the seams, guidance for the cases no
row names, and a layered scaffold. The order matters: the clone first matches the source
exactly, then gets quieter only through the idealization plan.

## Inputs

- Everything from stages 1 to 6: captures, motion, probes, copy, tokens, API catalogue, soul,
  voice, recon and `build.md`.
- `target.yaml` `intent`, for the seams, and `clone.build`, for whether to scaffold.

## How it works

1. **The ledger.** Import every capture, trace, probe, string, token, endpoint and soul decision as
   a row, then add by hand what no import sees: interactions, data and backend behaviour, sound.
   Every soul decision gets at least one protected row. Protected and loved rows are `P0`.
2. **Complaints.** Each gets a disposition: `fix`, `keep` (it is the soul) or `out-of-scope`.
3. **The idealization plan.** Every intended difference from the source, and nothing else. Each
   change cites a `fix` complaint or a `slop` ruling, names its rows and the soul it must not
   touch, and draws its replacement from the product's own palette, type and motion. The budget:
   **at most 15 percent of rows changed, and zero protected rows**. An empty plan is valid.
4. **`plan.md` and `seams.md`.** The stack (match the source's unless there is a reason), the
   build order (tokens, components alone, screens, behaviour, motion, copy, improvements last),
   risks, and what is out of scope. Seams name where we will make it ours, plus restraint rules
   with numbers taken from the source.
5. **The `.ghost/` package.** Builder guidance in Ghost's format, written only from observed
   evidence: `brand.md` from the soul, a foundation per topic, a pattern per captured surface with
   a Skeleton, a context per situation. Each decision has a `for:` line, evidence pointers and
   concrete values; anything inferred is a hypothesis; no em dashes. Builders `gather` and `pull`
   from it (with `--no-events`), judges run `review` from the clone repository when `checks/` exists
   (or `pull` the governing guidance otherwise), and every later correction becomes a small cited
   commit (the curator loop).
6. **The scaffold.** The clone's layers, seeded from the run, unless `clone.build` is `false`.
7. **The spec review**, when the run stops here: a fresh judge from another family scores the
   seven rubric dimensions on the spec itself ([docs/rubric.md](../rubric.md)).

## Commands

```bash
Y ledger import --from manifest     # also motion, probes, copy, tokens, api, soul
Y ledger add --kind K --id ID --title T ...
Y ledger verify
Y voice check --dispositions
Y idealize check && Y idealize render
npx -y @design-intelligence/ghost@0.37.0 validate --package "$YOINK_RUN/.ghost"
npx -y @design-intelligence/ghost@0.37.0 gather --no-events --package "$YOINK_RUN/.ghost" "<task>"
npx -y @design-intelligence/ghost@0.37.0 pull --no-events --package "$YOINK_RUN/.ghost" <ids>
Y scaffold <clone dir> --stack web|react && Y lint-layers <clone dir>
Y rubric compute --mode spec        # only when the run stops at the spec
Y report 7
Y check --stage 7
```

## Outputs

| File | Holds |
|---|---|
| `parity-ledger.json`, `parity-ledger.md` | One row per thing to reproduce, with evidence, priority, check and status |
| `idealize.json`, `idealize.md` | Every intended change, within budget |
| `plan.md`, `seams.md` | Stack, layers, build order, checks, risks; seams and restraint rules |
| `.ghost/` | `manifest.yml`, `brand.md`, foundation, pattern and context nodes |
| The scaffold | Tokens, components, screens, copy, assets, behaviour |
| `rubric/spec-review.md` | The spec review, when `clone.build` is `false` |

## Pass criteria

- The ledger verifies and covers the manifest; every soul decision has a protected row.
- Every complaint has a disposition; `Y idealize check` passes and `idealize.md` is current.
- `plan.md` and `seams.md` have every heading.
- `.ghost/` validates with 0 errors, one `for:` line per node, no em dashes, and one fallback section.
- Unless `clone.build` is `false`, the scaffold exists and passes `Y lint-layers`.
- `Y check --stage 7` passes.

Full contract: [references/stage-7-spec.md](../../references/stage-7-spec.md) and
[references/ghost.md](../../references/ghost.md)
