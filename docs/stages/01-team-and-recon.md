# Stage 1: The team's own words, and recon

Before touching the product, find out what the people who made it say they were doing, and what
their public material shows about how it is built. A decision you can read in their words is one
you do not have to guess from pixels. Nothing in this stage touches the product itself.

The stage has two halves: the team's own words (`team.md`) and recon (`recon/RECON.md`).

## Inputs

- `target.yaml` from [stage 0](00-intake.md): the product's name, URLs, repos and any known people.
- Public material only: pages anyone can open logged out, plus the user's own session where
  `target.yaml` says so.

## The team's own words

Start with the design credits: who designed it, and their case study or portfolio, which often
names the typeface the CSS never exposes. Then the product's own writing, its open source, founder
and designer posts, talks and podcasts, launch threads, job posts and engineering posts. Answer
five intent questions with a quote or `Not found:`: the **Name**, the **Motif**, what they are
**Against**, the **Hero** of their story, and what they **Never** say or do.

## Recon: the nine SOURCES

| Id | Where | What it reveals |
|---|---|---|
| `careers` | Careers page, job boards, archived postings | Stack, team shape, what they build next |
| `team-x` | Team members' posts, found from the team page, LinkedIn, GitHub, speaker bios | Why decisions were made, behind-the-scenes shots |
| `help` | Help centre, docs, wiki | Features, limits, edge cases, terminology, pricing mechanics |
| `api` | API reference, schemas, webhooks, MCP tools, rate limits | The real data model |
| `video` | Walkthroughs and demos | Flows and states the logged-out site never shows |
| `changelog` | Changelogs, release notes, version history | How it evolved and where it is heading |
| `trust` | Status, subprocessors, security, DPA | Infrastructure providers |
| `packages` | GitHub orgs, npm, PyPI | SDKs and open-source parts |
| `bundles` | robots.txt, sitemap.xml, public bundles | Every public route, framework, asset hosts |

Each walkthrough video gets frames at every scene change (and at least every 5 seconds), a full
timestamped transcript, and a breakdown tying transcript lines to frames. Terms of service and
robots.txt are respected, and people are recorded by role and public handle only.

## Commands

```bash
Y render <url>            # renders an app-shell page: DOM, text, full-page shot, media URLs
ffmpeg -i video.mp4 -vf "select='gt(scene,0.3)',showinfo" -vsync vfr frames/scene-%04d.png
ffmpeg -i video.mp4 -vf fps=1/5 frames/t-%05d.png
Y report 1
Y check --stage 1
```

By hand: searching, reading and quoting, with whatever search and fetch tools the host has.

## Outputs

| File | Holds |
|---|---|
| `team.md` | Sources, design credits, quotes with links, the five intent lines, principles, series templates, stated stack, claims |
| `claims.json` | Every checkable thing they said or published, for stage 5 to settle |
| `recon/RECON.md` | A Sources row per category, stack, data model, features and limits, evolution, walkthroughs, people, not found |
| `recon/walkthroughs/<video>.md` | The timestamped breakdown of one video |
| `raw/recon/`, `raw/social/` | Downloads, frames and media: someone else's work, never promoted |

## Pass criteria

- `team.md` has every heading, at least three linked quotes (or a stated reason, with the
  searches tried), all five intent lines with a link or `Not found:`, and a design credit or
  `Not found:`.
- `claims.json` holds at least one claim, or `"none_found"` with a reason.
- `recon/RECON.md` has every heading, and its Sources table has all nine categories, each with a
  link, `Not found:` or `Blocked:`. Every video has frames, a timestamped transcript and a breakdown.
- `Y check --stage 1` passes.

Full contract: [references/stage-1-team.md](../../references/stage-1-team.md) and
[references/recon.md](../../references/recon.md)
