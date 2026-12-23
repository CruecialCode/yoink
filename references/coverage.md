# Check the sources behind a feature

A support index can agree with its own sitemap and still miss a collection, an obsolete page or a working demo. Check **discovery**, **understanding** and **proof** separately. Both tools below run offline on private, authorized captures. Use the normal [action log](safety.md). Never retain credentials or signed delivery parameters.

## Traverse Help

Locate the product's official documentation even if the only starting point is the product name. Check the app's Help menu, support links, public search and official site. Run `Y help-map next` to see the discovery steps on a new run. Full software studies require an inventory. If no documentation exists, record the official places checked in `official`, the searches tried in `search` and the finding in `none_found` in `recon/help-search.json`. Give a distinct, concrete sentence in each field. For a known site with restricted access, record the blocked pages in the inventory.

Start from the rendered home, public sitemaps, a few help searches using the product's vocabulary and any exact pages the user sent. Open the nested collections, pagination, breadcrumbs, related links and links in the article itself. Expand answers, switch tabs, inspect screenshots, play tutorials, read tables as rows and check external references separately. Preserve a dead link and what it displayed. Confirm URL, title, article and revision after navigation settles. A second page can still show the first page's content.

Save a file per page. The command understands numeric article slugs in Intercom-style URLs, ordinary paths and positive numbered `?page=` pagination. Give other query-driven sites distinct stable public paths in an adapter, retaining their correspondence privately. Keep separate locales. Use `nav` or `breadcrumb` for a parent link so it cannot inflate a collection.

```json
{
  "requested": "https://example.test/help/articles/42-old-name",
  "url": "https://example.test/help/articles/42-new-name",
  "title": "Updating a translation",
  "when": "2026-01-01T00:00:00Z",
  "kind": "article",
  "body": "Choose a language.\nReview the changes.",
  "all": [["Translations", "/help/collections/6", "nav"], ["Review", "/help/articles/43", "body"]],
  "media": [["iframe", "Review tutorial", "https://media.example.test/embed/123"]]
}
```

Use `root`, `collection`, `index` or `article`. Set `count` when a collection announces a total outside the English “N articles” pattern. Supply `headings` and `tables` if available. For a genuine removal set `state: "gone"` and a specific `reason`, for restricted access use `"blocked"`. A blocked route remains unverified.

Put the inputs in `recon/help-pages.json`. Sitemaps can be URL lists in JSON or XML urlsets. Expand sitemap indexes first.

```json
{
  "roots": ["https://example.test/help/"],
  "sitemaps": ["raw/help/urls.json"],
  "search": ["https://example.test/help/articles/42"],
  "captures": ["raw/help/home.json", "raw/help/42.json"]
}
```

For a full study set `"renderedArticles": true` in the manifest. Capture the visible article `heading`, its own `body` without navigation or recommendations, a count of still-`closed` disclosures and `details` as pairs of label and expanded text included in the body. Record zero and an empty array when there are none. A heading and a finished page load can precede the first paragraph. Wait for the article itself and reopen apparent blanks. Distinguish a genuinely empty entry from a delayed paragraph, an image-only lesson, a video or an access limit.

Run `Y help-map scan`. Open the outstanding URLs from `recon/help-index.json` using an authorized browser, add the new files and repeat until the frontier is empty. Resolve count differences. Always examine the lists outside the tree and the sitemap. Revisit old links after a release. The command never visits a URL itself.

When a run starts or resumes, check `Y status` and `Y help-map next`. The queue returns to the actual passages and demonstrations, including changes to material already reviewed. Put the most important article and collection keys in the optional `focus` list in `recon/help-pages.json`. This changes order only. Before implementing a feature, use `Y help-map next --article 42 --linked --all --json` to read the article with its neighbors. Inspect `followups` even when the article has no open cases. It includes body links in both directions and outgoing related articles, including unavailable targets. Repeat on each newly relevant page until prerequisites, exceptions, notification timing and reversals have owners. A feature may promise an email while an account article defines who gets it and when. Repeat `--article` or `--collection` to combine sources. Look back from the implementation with `--row ID`. Keep the raw text private.

### Divide a large source review

When the owner requests a headless first pass, work from one captured inventory and a named source tree. Include changes already in the working tree. List the directories that cover entry points, client serialization, service, jobs, data model and delivery. Avoid generated output, credentials and captures. Choose the number of simultaneous readers to fit available memory. A worker count sets the number of packets, so you can review them in smaller waves.

```sh
Y help-split plan --round first --workers 8 --code /path/to/checkout --source ui --source src --source service
Y help-split collect --round first --code /path/to/checkout --json
```

The plan uses available articles including those outside the tree, counts media separately, and distributes work by nonblank lines and media count. Each reviewer gets a private `recon/code-first/review-N/source.txt`. Keep neighboring articles together when assigning multiple packets to one reviewer. A repeat plan needs a fresh round name. Plan and collect read local files only. They never launch reviewers, run the product or update the proof ledger.

Write `coverage.tsv` beside each packet with one row for each independently fallible effect. Use eight tab-separated fields in this order.

| Field | What to record |
|---|---|
| Article | Canonical key in the packet heading |
| Lines | One-based spans like `7,9-11`. Use `-` for an article with only media |
| State | `wired`, `partial`, `missing`, `uncertain`, `context` or `retired` |
| Actor | The person or service taking the action |
| Action | Trigger, important condition and expected outcome |
| Code | Relative `path:line` anchors separated by `\|`, or `-` when no trace exists |
| Reason | Specific gap, search boundaries, conflict or exclusion. A full trace can use `-` |
| Priority | `P0` for a blocked journey, data loss or access failure, then `P1` and `P2`. Use `-` for context or retired controls |

Trace a reachable control to its effect and the next place a person sees it. A declaration, a matching string or an isolated component is insufficient. Both wired and partial rows need real code anchors. Give background work, alternate entry points, permission changes, empty results and recovery separate rows. A removed feature needs a source saying so. A media-only article stays uncertain until someone can inspect it. Context cannot excuse a feature hidden in a table, movie or example.

Collect names uncovered lines, duplicate actions, malformed rows, stale packets and changed code. It flags claims of absence or uncertainty when code changes, including newly added files. Identify what each reviewer actually read before accepting a changed anchor. Split the implementation by independent files, reserve shared routing and migrations for one owner, and make that owner check the full path after merging. Keep the first counts as a baseline. Multiple articles may describe one change. Estimate the remaining work from their shared causes and dependencies. Return to the media queue and the product for proof.

### Split each promise into actions

At stage 7, use the content hash of each article and cover its nonblank lines and one-based media positions in `recon/help-review.json`. Copy the line numbers from `Y help-map next --stage 7 --json`. Include every table cell in the rendered body. Read across each row. Split a sentence wherever two outcomes could fail independently. “Submit text, a file or a recording” needs three submissions. Try each again after refusal. Check who can see it, how they know and what they can do next.

When two articles disagree, follow their links in both directions. Check the audience, feature, version and any explicit correction. Pin both passages and test the case that distinguishes them. An attempted task, a completed assignment and permission to advance can be three different facts. Keep an unresolved conflict visible.

Record the actor, action, effect, expected change and ledger row IDs. Use `provider` for a capability that needs a live response, such as `ai-text` or `speech`, or for an integration named by the source. Keep the implementation's provider choice in the candidate manifest. Opening controls and confirming an existing proposal need no fresh generation. For media-only articles use `lines: []` and give each part a media position. Give separate controls, modes, permissions, exceptions, limits, reversals and recovery their own cases. Repeat line ranges as needed. Use `kind: "context"` or `"retired"` with a specific reason in `expect` and no rows for non-product material. A wholly excluded article also needs an article-level `exclude` explaining why. Challenge exclusions during review.

```json
{
  "example.test/help/articles/42": {
    "sha256": "<content hash from help-index.json>",
    "parts": [
      {"lines":[1,1], "role":"author", "action":"Open language picker", "effect":"view", "rows":["language"], "expect":"Only authorized languages are selectable"},
      {"lines":[2,2], "role":"editor", "action":"Discard a change", "effect":"save", "rows":["review"], "expect":"The previous edition survives reopening", "media":[1],
       "clips":[{"position":1,"moments":[
         {"ms":250,"observed":"Pending change selected","file":"raw/start.png","sha256":"<digest>"},
         {"ms":800,"observed":"Original wording returns","file":"raw/end.png","sha256":"<digest>"}
       ]}]}
    ]
  }
}
```

Pin what the picture shows. For each decoded static image in a part, include a `stills` entry with its one-based `position`, `source_sha256` from the image inventory, run-relative `file` and `sha256` of the inspected image or crop, and an `observed` description. Check every visible setting, shortcut and role, including controls omitted by the prose. A menu showing a choice proves that it exists. Keep unfilmed outcomes as separate cases without borrowing frames of a different action.

For embedded demonstrations pin at least two distinct observations with increasing millisecond offsets for each action. Context also requires inspection. Reuse a moment only where it shows the specific action. Inspect the lead-in, press, outcome and return. Review changes between them at motion speed. Keep sound, captions and any cut that hides a step. If inaccessible, record `blocked` with the reason in place of `moments`. Stage 8 keeps it open.

### Prove the effect

Obtain each `case` key with `Y help-map next --all --json`. It binds the source, test and referenced material. In isolated staging, run the action through the real interface. Trace the command, durable result and next view. Capture refusal and revocation separately. Compare each result with the cited source before marking its ledger rows matched. Keep a trace or probe reference to the receipt file on every linked row.

In `recon/help-proof.json`, pin a `manifest` with a run-relative `file` and its `sha256`. Set `target` to the same digest. Give the candidate JSON a nonempty `components` object mapping every participating build, resource bundle and service to its SHA-256 digest. Use `providers` to map capabilities to actual service or model names. The checker validates digest syntax and binds the manifest. Independently verify the artifacts it lists and check for omissions. Map `receipts` by case key to a run-relative `file` and its `sha256`. Each pinned JSON receipt repeats `case`, `target`, `passed: true` and `events` in order. Use aliases for people and objects. Each event gives its `event` name, increasing integer time `t` in milliseconds, `actor`, the same `object`, a concrete `observed` result and the matching local evidence `file` and `sha256`. Retain the actual evidence privately.

| Effect | Ordered events |
| --- | --- |
| view | input, result |
| save | input, result, reopen |
| deny | input, refusal, unchanged |
| share | input, receipt, reopen. Use the receiving account for both observations after sending. |
| revoke | input, revoked by another participant, refusal and unchanged with the original account |
| job | input, accepted, result, reopen |
| session | input, result, end |

Use a distinct observation file at every transition. A refusal may leave the original view byte-identical. Retain an independent observation of the refusal. For an improved row, link the receipt on its matched `ideal-` row. Record a `provider` event for the requesting participant whenever a provider is required. It follows job acceptance, revocation or, for other effects, the input. Verify each recipient in a separate share case. Check a suppressed notification against the real scheduling decision and delivery log. Give the exact `provider` and `live: true` with a sanitized trace of the actual response. Keep fixtures and offline recovery separate. Reopen from durable state. Replay the same case after edits to the source or build.

When a decision depends on seeing or hearing something, put the prerequisite in the action's `before` field. For example, use `"before": "The reader sees both labels on the diagram"`. Prepend a separate `before` event to the sequence above. Give it and `input` the same actor, object and explicit `role` as the action. Inspect the capture for the deciding detail before answering. Repeat with that detail missing or reversed. A test that answers from the author's file can pass with a blank screen.

When a click might reuse a prepared answer, check the network record on both sides of the click. Set `provider_use` to `fresh` or `prepared` on that action. In the pinned provider file record the returned `provider`, `live: true`, `request_sha256` and `response_sha256`. Repeat the response digest on the result event. For a prepared answer put the original provider event first, repeat that digest on input and confirm `additional_calls: 0` on the result. A reused answer earns no fresh generation credit.

For a separate check of a visual or audio answer, set `verified_media: true` with `provider_use` and `before`. Match `media_sha256` on the before event, provider file and its nested `verification` object. Hash the normalized material the person received. In `verification` include a distinct `request_sha256`, the same `response_sha256`, `live: true` and `accepted: true`. Inspect a detail absent from the caption. Repeat with the picture or sound changed. Keep traces local and omit private content.

Check what each service accepts and what it can return. For generated media saved by a `job` or `save`, set `provider_use` and `output_media` (`audio`, `video` or `image`). Record the latter in the provider file too. Bind the approved content and selections with the same `approved_sha256` on input and provider. Match the final file's `asset_sha256` on result and reopen. Pin a separate `delivery` file on reopen. Record its `stream`, the provider response digest as `source_sha256`, the same `asset_sha256`, a `decoded_sha256` for that stream, `duration_ms` for sound or motion and `verified: true` after inspection. A video made from synthetic speech needs an audio check. Compare two voices on the same sentence. Interrupt replacement and confirm the earlier recording survives. Replay a paid request and check the call count and the shared allowance separately.

For playback, capture the actual window twice inside the playing interval. Exclude controls, captions and the poster. Verify picture content in both samples before measuring motion. Cover the window, reveal it and repeat. A moving timer can accompany a blank native view.

Freeze the driver, any shared helpers and the success log with the build. Compare their hashes on launch and exit. Check the last expected action, including the reopened state, before accepting any run. Never overwrite an earlier review or revise a frozen driver in place.

Run `Y help-map check --stage 7` for the whole specification and `--stage 8` for proof. A bare `Y help-map check` defaults to stage 8. `next` is a reading queue. Its filters never narrow a gate. The checker verifies the declared references, hashes, event sequence and identity. Reviewers must look inside the evidence, challenge one missing action in a paragraph and work backwards from each control to the source.

### Check what an image does

An image can be a tutorial. Decode the original response, including extensionless assets, GIF, WebP, APNG and AVIF. Preserve the delays, disposal and final state. A poster, HTTP 200 or declared frame count cannot prove playback. Look for small changes under the cursor, including in a long hold. Identify the action, the first visible response and the settled result. Compare author and viewer recordings separately.

For rendered articles, key `recon/help-images.json` by each normalized image key in the scan. Record the source byte `sha256` and number of `frames`. For animations give a local `timeline` and its `timeline_sha256`. Use a JSON array of decoded frames with zero-based `i`, cumulative start `ms` and `delay` in milliseconds. Keep thumbnails separately. Record `blocked` with a reason for an unavailable image or `partial` with the first failed frame for a damaged stream. Retain only the decodable portion in the timeline. Neither clears the final check.

At stage 7, tie each animated position to an expectation in its article part. Include the position in `media` and add `motion` as a list of objects with `position`, source `sha256` and `frames` as a pair of distinct frame indices. Check each interaction separately. A changed source reopens those judgments even at the same URL.

## Audit release pages and demonstrations

Save original or rendered HTML without executable capture scripts. Put exact sections from the brief, images that could show the product, and claims outside the markup in `recon/source-pages.json`.

```json
{"pages":[{"id":"spring","url":"https://example.test/spring#review","file":"raw/spring.html","anchors":["review"],"images":true,"claims":["A reviewer can reject one change"]}]}
```

Run `Y coverage scan`. Check `recon/source-index.json` for absent anchors, every heading, custom player, iframe, stream, lazy image, source set, poster and inline playback ID. A scan cannot see unrendered data or every custom attribute. Reconcile it with the actual page, rendered controls, delayed content and permitted media requests. Add missed states to the manifest. Flag repeated URLs reused in distinct sections. When a film is public, look for the whole sequence including the trigger, transition, outcome and return. Inspect short interactions at a finer interval and retain sound or captions where relevant.

Key `recon/source-review.json` by item ID. Each entry needs `page_sha256`, `kind`, `note`, and at stage 7 a list of `checks` with a ledger `row` and a falsifiable `expect`. An `observed` player needs ordered `moments` with seconds `t`, a local `file` and its `sha256`. An observed image needs `asset` with file and hash. A `claim` still needs direct evidence before parity. Use `blocked` for unavailable sources and `context` with a reason for non-product material. Check the frame itself against the note.

## Controls hidden at rest

An always-visible overflow menu can sit beside a second menu that appears only on hover. A child at opacity one can still be invisible inside a transparent group. A recommendation or an assignment can arrive hours after registration. Treat an empty first visit and a populated return as separate states.

1. At a named route, role, viewport, zoom and content state, save the resting frame, rendered layout and accessibility tree. Inventory action labels even when no button is visible. Inspect ancestor opacity, visibility, clips and hit testing. Look for submenus and split buttons next to a primary action. Include the final row and content below the fold.
2. On a permitted page, `Y reveals script` prints a passive browser expression. Review it and run it with the authorized browser tools where allowed. Save its JSON alongside the matching screenshot inside the private run, once at rest and again for hover, focus with the pointer away, each open disclosure, dismissal and settled return. Scope each series to the same route, role and viewport. Keep raw labels private, as they may contain personal information.
3. Run `Y reveals scan raw/rest.json raw/hover.json raw/focus.json raw/menu.json --json`. The queue uses zero-based control positions. Labels require explicit `--names`. Match repeated or changing labels by inspecting the layout and original frames. The command detects some hidden and inserted controls. It cannot prove visual occlusion, inspect cross-origin frames, model native input, establish identity in a reordered list or infer action semantics. Check frames, shadow roots, clipped lists, canvases, pointer-only gestures and native equivalents manually.
4. Test the visible target. A tooltip, its trigger and a field can share a label. Record the receiving role and bounds, then check what actually changed. Scroll over a control within a long menu and over the gap beside it. Which pane moved? After Escape, verify the dismissed control is absent from the whole view and focus returned to the trigger.
5. Map each discovery to its own input, role, option list, effect, recovery and evidence in the product specification. Check each half of split controls, focus restoration, menu flipping, role denial and behavior after returning later. Use safe navigation only. Keep a destructive or externally visible consequence untested on the source unless separately authorized. Reproduce it with disposable data on the candidate. Put missing source states in the ledger, even if a screenshot looks complete.

## Shared outcomes and visual scale

Run `Y journeys scan` against the ledger. Also inspect roles, invitation controls, participant views, cursor movement, side effects and change notifications in the source. Search can miss indirect language. Manually add missing journeys. One person's screenshot cannot establish what a second person saw. Use distinct disposable accounts in an isolated environment. Avoid submitting answers, presence, invites or responses to a real shared room during research.

Write `recon/journeys.json` with `shared` and `density` arrays. Every pin is a run-relative `file` with a byte-exact `sha256`. Keep raw evidence private. Use aliases for people, objects and sessions. Never put tokens, participant details or real IDs in the trace.

- Each shared entry lists ledger `rows` with one receiving outcome, a pinned `source`, and specific `actor`, `observer`, `anchor`, `action`, `expect`, `recovery` and `denial` descriptions. Split independent outcomes. For a false search match supply only rows and an `exclude` reason. For inaccessible source behavior record `blocked` and the evidence-based `substitute`. Keep those claims open even if your implementation works.
- At stage 8 pin a JSON `trace` with eight `events` in order. Use `before` (actor), `watch` (observer already connected), `change` (actor), `receive` (observer without reload), `reconnect` (observer on the same client), `deny` (outsider), `revoke` (actor) and `denied` (former observer). Each event includes a distinct PNG pin, increasing integer `ms`, `kind`, `role`, `session` (stable client alias), `account`, common `object` and concrete observed `result`. Tie the mutation, receipt and reconnect together with a common `change` alias. Record `reloaded: false` on receipt and `access: false` on both refusals. Preserve underlying action logs and authoritative readbacks for review. Challenge conflicts, stale local state and hidden data separately.
- For density choose a repeated list or toolbar landmark. Each entry specifies `row`, `anchor`, logical `width` and `height`, a `source` and, at stage 8, a `candidate`. Each side is an uncropped native PNG pin plus `dpr`, logical body `text` size, header `chrome` height, row `pitch`, count of fully visible `rows`, and a pinned JSON `measure`. That record repeats the five metrics, includes `frame` (image digest), `method` and the measured logical `tops` of those full rows. Divide pixel coordinates by the actual device ratio. Compare the same state, zoom, content and logical viewport. The check flags changes over 1 point for body type, 4 for header height, 3 for pitch, or any change in visible count. Check wrapping, clipping, small screens, interaction targets and the surrounding host by eye too.

For each density pair, name the moment in `state`. Use stable aliases for `role`, `route`, `mode` and `focus`, plus a numeric `zoom` factor. For example a writer editing the second paragraph at 150% has `{"role":"author","route":"lesson","mode":"edit","focus":"paragraph-two","zoom":1.5}`. Repeat the independently observed state in each measurement. Measure the resting view, the consequential moment and the return. Use a passage that wraps or a cell next to a destructive action. Leave unsupported states open.

Each measurement also records `origin: "viewport"`, `landmark` (the object you agreed to compare), `ink` (all glyphs of a protected line at their intended bounds), `clip` (its effective visible region after every ancestor clips) and `overlays` (an array of opaque rectangles that could obscure it, empty when clear). Rectangles use logical left, top, right and bottom edges. Obtain the full ink extent from an unobstructed frame or font measurement. Tracing only surviving pixels hides a clipping bug. The check catches landmark drift over four points, lost glyphs and collisions. A perspective-corrected launch image can establish hierarchy and content. Only an uncropped capture at known scale can establish viewport geometry. Keep the original, any transformed detail and the transformation separate.

At stage 8 set a top-level `target` with `channel` (`development`, `packaged` or `installed`) and `binary` (the expected executable SHA-256). Each candidate measurement pins a `launch` receipt. At capture time independently record the observed process channel, its `binary` digest and the `frames` array of PNG digests. Record revision, loaded resources, hot reload state and exact launch path in private receipts. Reopen the destination the user actually launches and capture again before claiming delivery. Development and packaged proofs only establish their own channel. When adding these fields to older runs, recapture anything without trustworthy provenance.

Synchronous delivery is the default. Where the source explicitly promises delivery on the next visit, use `delivery: "next-visit"`, a destination `route` alias and `visitEvidence` with the exact supporting passage from the pinned text. The observer establishes the prior state in `watch`. Insert a ninth event, `visit`, immediately after `change`, with the observer's navigation `input`, the same change alias and a distinct frame. Use that route on visit, receipt and reconnect. Receipt still requires no reload after the visit. An email, a live update, a badge and the result of opening a queue are separate outcomes. Keep presence and real-time collaboration on the original synchronous contract.

Run `Y journeys check --stage 7` for plans and `--stage 8` for candidate evidence. Private runs with the file also check it inside `Y check`. The command catches missing and inconsistent proof. It cannot judge whether statements agree with the actual pixels, network events or permissions. Have the reviewer compare them.

### When the same account changes roles

`Y journeys scan` also suggests `roleChanges` to investigate. Check the source before treating a match as a product promise. These are leads independent of the shared delivery checks.

Save work with a disposable account. Revoke a permission from a second account and try the old action in the still-open window. Capture the server’s refusal and read the record back. For a temporary preview, try a real action, return to the original role and compare the record and reports with a fresh account. Restore access, retry a delayed action and check what resumes after restart or upgrade.

Attach private before, during and after captures and the readbacks to the affected ledger row. Have the reviewer inspect them directly. `Y journeys check` verifies shared traces between distinct accounts and leaves these same-account leads and evidence to human review.

## Recovery on a candidate

Use disposable accounts and records in isolated staging. Separate storage, caches and configuration. Disable sync or point it at staging. Never interrupt a live service or use a live account for these drills.

**First visit.** Hold the list responses. Capture the initial wait, leave and return twice, then capture the replacement while it waits. Give older responses distinct records using a fixture or filter change. Release the latest response first, then any older ones. Capture after each settles. The current records must survive. Distinguish a visible wait from a confirmed empty result.

**Retry.** Fail the first read. Capture the error, hold all retry responses and press Retry twice quickly. Expect one active retry. Capture the wait with the error cleared, release the responses and capture recovery. For an app with queued writes, save a unique edit offline. Reconnect through another view, reopen and check the record and write log for exactly one committed edit.

**Deadline.** Start two timed attempts with different outcomes. Close both clients. After expiry inspect the durable result before reopening either client. A read can trigger settlement and hide a missing background job. Repeat with a late submission and a service restart. Check once for each result, credit and next permission.

**Privacy.** Compare what each role receives before and after approval. An ordered list can disclose a solution even when the answer field is missing. Change only one source or permission while a suggestion is in flight. Check the actual provider inputs, saved suggestion and reopened result for newly excluded material.

**Upgrade.** Pin both builds. Start each case from a fresh copy of a consistent read-only snapshot including sidecar files. Interrupt conversion midway and, for a staged swap, again just before the switch. Check that retry finishes once or the old build recovers its intact original. Look for stranded copies and missing or duplicated records. After a clean switch, edit and restart on the new build. Read back the edit and prior records. Probe an incompatible old build only on a separate copy of the upgraded store. Expect a documented downgrade or a clean refusal. After refusal, compare store and sidecar hashes and read the records again with the new build.

Attach captures, readbacks, build and snapshot hashes and a private request trace to the affected ledger row. Include operation, view, input alias, request alias, dispatch and settlement or cancellation times and outcome. Human review covers these drills. Neither `Y check` nor `Y journeys check` validates them.

## Check a port against its source

Cite the passage describing each action. Record observed behavior separately, with direct evidence or a specific demo frame. In isolated staging, try the action on a selection, a whole work and a locked source. Record who can see each change after reopening. Keep conflicts dated.

Label intentional summaries and adaptations. Never substitute them for the author’s words. Freeze an authorized revision privately. Inventory ordered text, style ranges, link targets, tables, answer keys and media placements independently of the importer. Include empty sections, repeated phrases and cases just below and above each size limit. Check for explicit refusal or a complete import.

Verify credit separately from the body. Match the byline to the publisher's listing by stable identifier and canonical link. Check repeated titles and distinguish the publication, writer and later contributors. Swap two credits to test the comparison. Keep credit visible in search, generated citations, collections and reopened items.

For a faithful port, compare the entire inventory after save, reload, test publication and cold reopening. Isolate the original by hiding additions or exporting the base layer. Require exact sequence equality with no omissions, substitutions or extra material. Totals cannot establish fidelity. Test the comparison by paraphrasing a passage, swapping sentences, replacing one with a duplicate of equal length and changing a link behind the same label. Report the first difference for each.

Inspect first, middle and final passages at actual size. Track each asset separately through reference, rendering and playback. Enlarge images. For each clip, distinguish a poster from a moving playhead. Check the starting cue, pause, seek and resume against the visible frame and timestamp. Compare frames inside the player away from controls. A clock can advance over a blank picture. For audio, verify the expected sound and cue boundaries. Mark untested items unverified. Recheck identity and access on reopen. A reused URL can point to a different work. Never serve withdrawn content from the archive.

Match each capture to the intended item by stable ID and visible bounds. Check every table in order, including the final cell even when blank. Investigate identical captures of different targets. Two items near the end can share a viewport. Show where each sits or recapture it in focus.

For background work, record the submitted revision. Edit the source while the job runs. Verify which revision supplied the result and how conflicts surface. Cancel a refinement, let a late reply arrive and reopen. The pending proposal and local edits should survive. Check that nothing was published.

Attach private revision hashes, inventories, ordered differences, negative tests, media captures with item IDs and bounds, readbacks after reopening and cancellation traces including late replies to the affected ledger rows. Human review covers these drills. Neither `Y check` nor `Y journeys check` validates them.

## What passes

Run either command with `check --stage 1`, `check --stage 7` or `check --stage 8`. The corresponding checks run inside `Y check` for private runs. A full software study also checks discovery when no Help manifest is present. An updated source reopens its review. Stage 1 checks discovery for Help and disposition of release evidence. Stage 7 requires a mapping into the actual ledger. Stage 8 requires matching native evidence. A reviewer must still challenge weak observations, omnibus rows, claims disguised as context, quiet omissions and promises not delivered on a second device. The numbers measure coverage of the declared sources only.
