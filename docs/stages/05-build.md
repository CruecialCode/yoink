# Stage 5: How it is built

Reverse-engineer the technical build from the shipped artifact, and settle every claim from
stage 1. It comes after taste and intent because code also tells you whether a choice was made
or inherited, and before capture because the routes, windows and endpoints it finds shape what
stage 6 drives.

## Inputs

- `claims.json` and `recon/RECON.md` from [stage 1](01-team-and-recon.md): what to verify.
- The artifact: public source, the web bundle, an Electron `app.asar`, a native app bundle.
- The network log from stage 6's driving, for the API catalogue.

## How it works

Use REA wherever it applies, keep its evidence in `raw/rea/`, and say in the report what it gave.
Separate what was observed, what is inferred, and what is unknown: static analysis never proves
something ran.

| Kind | Main moves |
|---|---|
| Web | Read the open source first; analyse the bundle (framework, routes, endpoints, source maps); inspect the page's storage and response shapes; build the API catalogue from the network log; record performance numbers |
| Electron | List the archive before analysing it (the renderer is often unpacked beside it); analyse the main process, preload, IPC and windows; extract CSS, fonts, images and sounds |
| Native Mac | Linked frameworks and entitlements, nibs and storyboards, the asset catalog, the live accessibility tree |
| AI products | Prompts, tools and models from the artifact and the wire; asking the product only when `target.yaml` allows sending messages |

Evidence from code feeds back into stage 4: an untouched library theme is evidence of `center`,
a hand-written shader is evidence of `costly`.

## Commands

```bash
Y chrome start <url>              # a browser REA can attach to; prints the endpoint
rea analyze-web-bundle <endpoint> <target_id> --fetch-source-maps
Y chrome stop
Y asar <app.asar> --list          # look before analysing
Y asar <app.asar> --extract raw/asar/
Y api build                       # raw/net/*.jsonl into api/endpoints.json and api/README.md
Y ledger import --from rea <file> # a reconstruction obligation ledger, when REA made one
Y report 5
Y check --stage 5
```

Exact REA commands per kind are in `references/instruments.md`.

## Outputs

| File | Holds |
|---|---|
| `build.md` | Architecture, stack, routes, state, API, auth, realtime, performance, assets, AI, claims, unknowns |
| `api/endpoints.json`, `api/README.md` | Method, path template, query names, statuses and shapes; never values |
| `claims.json` | Every claim with a verdict (`verified`, `refuted`, `partly`, `unverifiable`) and evidence |
| `raw/rea/` | REA's evidence records |

## Pass criteria

- `build.md` has every heading, each filled or marked "none" with a reason.
- `api/endpoints.json` exists (it may be empty, with the reason in `build.md`).
- Every claim has a verdict, and every verdict but `unverifiable` has evidence.
- REA evidence is in `raw/rea/`, or the report explains its absence.
- `Y check --stage 5` passes.

Full contract: [references/stage-5-build.md](../../references/stage-5-build.md)
