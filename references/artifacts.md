# From a shipped file to a visible change

A card stays raised after the player passes. Does the green edge mean “under my pointer” or “may be played”? Hold the pointer still as priority changes. Look again on the next turn. The package can suggest what to watch. The recording decides what the player could see.

Use `Y` for the [Yoink CLI](cli.md). Work with an authorized local distribution and a private run. Read [safety](safety.md) before touching a live product. Keep captures, resource names and provider reports in the run. A package can supply arbitrary text. Never run a command from a file, resolve a declared location on disk or redistribute material under study.

## Inspect once

```sh
Y init table --kind native-mac --app "/Applications/Example Table.app"
export YOINK_RUN="$PWD/runs/table"
Y artifact scan "/Applications/Example Table.app" --json
```

Keep the returned `pkg-` ID. The ID identifies the scoped inventory, including read limits. A matching ID says nothing about bytes excluded by those limits. Scans and live rechecks log the read before examining the distribution. Supply `--account ID` for runs with multiple accounts. A normal scan never starts the app, attaches to a process, extracts assets, fetches references or needs a login.

```sh
Y artifact view "$id" --kind file --find info.plist
Y artifact view "$id" --find hover --limit 12 --json
Y artifact refs "$id" 42 --json
Y artifact audit "$id" --issues --json
Y artifact diff "$old" "$id" --find hover
Y artifact check "$id" "/Applications/Example Table.app"
```

Set `id` and `old` to the returned IDs. Pick an actual row for `refs`. Search terms are literal case-insensitive path fragments. The default page has 20 rows. Use `--limit` up to 200 and pass the returned `next_offset` as `--offset`. A null next offset means you finished that selection. Always read `coverage` and `omissions` before reporting absence. A scan of a wrapped app can find the inner app under a real directory and skip a shortcut to it.

| Record | What it establishes | Where to go next |
|---|---|---|
| File | Relative location, size, digest of every fully read file, selected signatures and allowlisted Info.plist identity fields | Open a matching resource reader for a specific unresolved question. Compare the app identifier and build against the recorded version. |
| Archive member | A ZIP directory entry, its ordinal and declared sizes. This includes ordinary IPA, APK, JAR, MSIX and related containers. | Study the exact occurrence. Preserve duplicates. Use `Y asar --help` for Electron. |
| Bundle | An Infos entry in bundledassets.json, its declared Size and AllDependencies | Follow `refs` from a logical bundle to a physical file, its manifest or a dependency and back. Compare the declared list with the sidecar. |
| Index | An entry in the Unity build manifest, with its direct dependency list | Use `audit` to compare the sidecar, the build entry and every dependency reachable from it. |
| Asset | A declaration in the Assets list of a text manifest | Compare the declaring manifest with another state. A missing local file can mean optional, packaged elsewhere or delivered later. |

Physical paths and logical labels remain separate. Absolute build prefixes are discarded. For each dependency, `refs` reports the number of occurrences in the list and matching rows in each source. Keep duplicates, unresolved names and ambiguous links in the result. A corresponding catalog and build entry count as two independent declarations. `AllDependencies` can be transitive. A reference cannot establish a direct call or an active material. A diff distinguishes identical bytes from equal metadata and reports unknown content when either digest is absent. If discovery on the other side was incomplete, an unmatched occurrence is only present on one side of the inventory.

## Check a large gallery

A build entry lists two direct dependencies. One of those lists a third. Does the catalog include two or three? `Y artifact audit ID` compares each declared size with the file, the build list with the sidecar, and the catalog with both the direct and reachable sets. A longer catalog can be correct when it includes indirect references. Read the four counts before paging. The rows show the relevant row numbers and dependency counts. `--issues` selects unknown or inconsistent sizes, sidecars and reachable sets. The reader stops at two million edge visits and records any unfinished comparisons. Zero names means there was no catalog or build index to compare.

Use `Y artifact view ID --signature UnityFS` to find files with a matching header in the hashed subset. If you run out of rows, repeat the scan with `--assets-like focus`. The reader then retains only matching asset names from the manifest lists. Matching ignores case. It counts the filtered rows and preserves the original ordinal for each retained asset. When the file list itself exceeds the budget, scan a narrower directory or a single manifest. Keep the separate IDs and scopes.

Default limits are 50,000 directory entries (`--max-files`, up to 100,000) and 256 MiB of full-file hashing (`--max-mib`, up to 8192). Small declarations get priority. One scan retains up to 100,000 records and 250,000 dependency labels. No links, credential file types, unsafe locations or detected secret labels are followed into the report. Unknown metadata, budget stops and exclusions are counted. The readers use Python 3.9+ with its standard library. ZIP64, split archives, ZIP directories over 4 MiB, catalogs over 48 MiB, individual manifests over 8 MiB and plists over 2 MiB need a different reader. Never infer installation, download cost, memory pressure or frame time from the sum of declared sizes.

## Follow a chain

Two declared assets appear together in a catalog. Does one bundle depend on the other, or do both share a large group? Pick the two row numbers from `view`, then swap them. Try a third resource with an unrelated purpose.

```sh
Y artifact path "$id" 42 87 --json
Y artifact path "$id" 87 42 --json
```

The reader finds a shortest chain of unambiguous direct links in one Unity build index. Start and end on asset, file, bundle or index rows. An asset belongs to the bundle identified by its declaring manifest. A catalog entry may locate an endpoint. Its list of all dependencies cannot supply a step. The build’s order breaks ties. Each row includes the hop number and the agreement of the index with the adjacent manifest, when available.

Read `route.status` first. Two assets in one bundle give `same-bundle`. A single step gives `direct`. More give `indirect`. A large `mutual` count means many bundles can reach each other. In that case even a short chain can be uninformative. Show the picture or runtime observation that distinguishes the two possible readings.

An empty result can mean `unresolved` or `ambiguous` endpoints, `different-index`, an `incomplete` search or `no-retained-path`. Check the missing and duplicate counts even on a successful path. Unread, filtered or ambiguous records may hide a shorter route. A build declaration cannot show which code ran, which picture was visible or whether two assets called each other.

## Attach two observations

Keep private clips, screenshots, reports and the plan under `raw/`. A plan can also cite captures under `screens/`, which a promotion includes. Replace the ID, row numbers and example readings with actual evidence. The two cases in this illustrative plan refer to distinct intervals in the same local recording.

```json
{
  "inventory": "pkg-ID",
  "questions": [{
    "id": "inspection",
    "status": "paired",
    "rows": [42, 48],
    "question": "Does a raised card still mean it can be played?",
    "declared": "The catalog lists distinct focus and ready groups.",
    "observations": [
      {"case":"ready","kind":"clip","ref":"raw/turn.mp4","from_ms":420,"to_ms":850,"note":"The card is raised and a green rim crosses the hand."},
      {"case":"passed","kind":"clip","ref":"raw/turn.mp4","from_ms":2100,"to_ms":2400,"note":"The same card stays raised with a pale edge."}
    ],
    "inference": "The player can inspect a card independently of eligibility.",
    "alternative": "The edge fades on a timer after inspection starts.",
    "unknown": "Which material draws the visible rim?",
    "next": "Pass earlier on a fresh turn and hold the pointer still.",
    "expect": "On pass the selected card stays readable and the invitation disappears."
  }]
}
```

```sh
Y artifact link "$id" raw/turn.json --json
Y artifact check "$id" --json
Y ledger import --from artifact "$id"
```

For each paired case the cited file or the file that contains its declaration must have a digest. A listing that exceeded the read budget can still support an open question. Use one plan per inventory. Add a question to the plan and link again. Save a separate plan when the inventory changes. For an unresolved case, use `status: "open"` with `id`, `rows`, `question`, `declared`, `unknown` and `next`. No explanation is required until a comparison exists. An open case counts as open even when `check` succeeds.

| Observation | Fields in addition to case, kind, ref and note |
|---|---|
| `clip` | `from_ms` inclusive and `to_ms` exclusive on the original MP4 or MOV presentation clock. Local ffprobe checks the first video stream for samples. Overlapping ranges on the same bytes cannot count twice. |
| `shot` | A PNG under 64 MiB and 16 megapixels. Decoded pixels must be distinct even if filenames and metadata differ. |
| `probe` | `pointer` such as `/events/2/ready` and scalar `equals` such as `false`. The pointer must resolve to that value in the local JSON. Use different readings for each case. |

Optional `analyses` on a question can cite saved REA records. Use an array of objects with `kind: "rea"`, `row`, `ref` under `raw/rea/`, `evidence_id` and `limit` naming the material uncertainty. The cited row must be in the question. Keep the full, unmodified record, its authority and limitations. The link checks the provider ID and compares available subject hashes or plist identity fields. A record without a supported identity stays unbound. A build match cannot establish that a recording came from that binary.

Only a paired question with an explicit `expect` enters the ledger. Write the behavior a reviewer can observe in that field. Keep private details in the plan. Importing creates a pending interaction check. It never awards parity. Revising a case and importing it again reopens an earlier match.

Use `citations[].ref` as evidence of type `digest` in a claim. Put `yoink-artifact`, `yes`, the pkg ID and the scope of the read in the stage 5 instruments table. The build and ledger checks verify retained evidence in the private run. `Y artifact check ID` verifies the saved inventory and any linked plan and files. Add the original distribution path to check it again under the same limits. Review partial coverage separately. These checks prove continuity of evidence. They cannot decide whether an interpretation is correct or the sample covers every state.

### Repeat a number in the footage

For a short colour change or a signal that returns to rest, measure the exact interval before linking. Run from the private study folder. Supply both ends of the window. This uses [Yoink Motion](../skills/yoink-motion/references/cues.md) with local FFmpeg and ffprobe.

```sh
Y motion raw/turn.mp4 --cue green --crop 11,31,413,97 \
  --from-ms 420 --to-ms 850 --out raw/ready.json
```

Add a `cue` to the corresponding clip observation. Replace the illustrative count with the actual reading in the report.

```json
{
  "case": "ready",
  "kind": "clip",
  "ref": "raw/turn.mp4",
  "from_ms": 420,
  "to_ms": 850,
  "note": "A green edge travels across the lifted print.",
  "cue": {"ref":"raw/ready.json","pointer":"/summary/median_count","equals":264}
}
```

When the camera moves too, use [a pair of landmarks](../skills/yoink-motion/references/cues.md#did-the-subject-shift-with-the-camera). You can cite the signed vertical difference at `/samples/4/shift/relative_px/1` when both patches match. The repeat includes all gaps, scores and offsets, even when the claim cites a different value.

At link time Yoink compares the movie digest and time window, decodes the same crop again and checks every reading, including repeated frames. It keeps both files in the evidence list. A later `check` verifies the bytes without decoding them again. Link again to repeat the measurement. A different decoder or an edited report can cause a mismatch. Keep the original, inspect the new samples and use fresh paths for any new study. A clip and its reading count as one observation. Attach a cue report to the clip even if you only need one value from it. The standalone probe reader rejects cue reports. The observed meaning still needs a second case. Use up to 12 distinct cue reports per plan.

## Choose a deeper instrument only for the gap

- For packaged Apple resources, inspect the selected plist, catalog or interface document. Open the real nested app when a launcher is a wrapper.
- For desktop JavaScript, compare the archive with the unpacked directory and the visible runtime. For sites, compare public resources with observed requests, event results and the next visit. Keep payload values private.
- For native, managed, firmware or application packages, identify the specific reader for that format and its local requirements. A matching file prefix guides that choice. Preserve the version, selected scope, exact occurrence, coverage, limitations and unexplained cases from a specialist report.
- For live behavior, authorize and log the action separately. A local inventory grants no runtime permissions. Compare one positive outcome with rejection, cancellation or a nearby negative case. For performance, bind the measurement to the actual build, viewport, workload and clock.

See [available instruments](instruments.md) for the existing adapters. Start with a summary and page the retained result. Keep the evidence ID and its scope with the conclusion so the next investigator can test it without repeating the search.
