# Stage 0: Intake

Decide what is being cloned, what may be touched, and what tools exist, before touching anything.

## Do

1. `Y init <slug> --name "<Name>" --kind <kind> --url <url> [--app /Applications/X.app] [--repo <url>]`
2. Fill `target.yaml` with the user. Ask only what you cannot find out yourself:
   - **Surfaces.** Every URL (marketing site, app, docs), the app path, public repos.
   - **Accounts.** Which exist for this run, and for each: `none`, `scratch` or `real`.
   - **Mutations.** Default `deny`. Anything else must be said by the user, per class and account.
     If the product can only be understood by creating things, ask for a scratch account.
   - **Intent.** What we will change later (name, brand, a backend, a model provider, a second
     game). Each becomes a seam in stage 7. "Nothing yet" is a fine answer: write `intent: []`.
   - **Use.** `private` (educational, may run on the source's assets) or `public`.
   - **How far.** Does this run build the clone, or stop at the spec and plan for someone else to
     build from? If it stops, set `clone.build: false`: nothing then asks for a scaffold or a
     running clone, and the run ends with the spec review at the end of stage 7.
3. `Y detect`. Read `instruments.json`. For each missing instrument, decide now what replaces it
   and say so in the report (see the table in [instruments.md](instruments.md)).
4. Set `depth` per stage. `full` unless the user narrows it. A stage set to `skip` still writes a
   report saying why.
5. Write `reports/stage-0.md`.

## Kinds

| Kind | Means | Main instruments |
|---|---|---|
| `web` | A site or web app in a browser | `Y measure`, `Y drive`, REA web bundle |
| `electron` | A desktop app that is a web app inside (`app.asar`) | `Y asar`, REA JavaScript analysis, `Y drive --attach`, cua-driver |
| `native-mac` | AppKit, SwiftUI, Catalyst | REA native analysis, cua-driver, ffmpeg |
| `mobile` | iOS or Android | device tools, screenshots and recordings, REA APK or IPA analysis |

One product often has several surfaces (a desktop app, a website, a docs site). Use the kind of the
main surface, list every URL, and capture each surface in stage 6.

## Done when

`target.yaml` loads and validates; `instruments.json` exists; `reports/stage-0.md` has all five
sections and its instruments table. Check: `Y check --stage 0`.
