# Field notes: a brand pass on a fintech brand (2026-12-09)

From a brand-only run with an early copy of the skill, on a company whose site is a modern
single-page app and whose identity was made by an outside studio. Each note must land in a stage
contract, script or check; where each one landed is recorded in
[INDEX.md](INDEX.md).

1. **Add a "find the design credits first" step at the top of Collect.** The single best source
   was the creative director's portfolio at the studio that made the identity. It named the
   display face that the site's CSS never exposed, and carried the launch image and its line.
   Search "<brand> brand identity", "<brand> case study", agency sites, Behance, Cargo, Are.na,
   and LinkedIn posts by designers before scraping.
2. **Say how to extract tokens from built CSS.** Modern sites ship Tailwind-style bundles. Add:
   download every linked stylesheet, grep `@font-face`, font-family counts, hex counts, and the
   brand's own CSS custom properties (here `--<brand>-color-*`), and note that light and dark
   values appear as duplicate tokens.
3. **Render the SPA, don't just fetch it.** The HTML was a shell. Add: headless Chrome full-page
   screenshot and `--dump-dom` to see real copy, images and video URLs, and save them.
4. **Social media pull: use the platform API with media expansions** and download originals at
   full size (`pbs.twimg.com ...?name=large`). Note series templates (here a recurring
   "Proud to work with X" card) as their own pattern in the team and voice stages.
5. **Fonts: add a licensing decision tree.** If the face is commercial (here both the text and
   the display faces), don't copy the font files into deliverables; record the files' URLs as
   evidence, pick a free match, and state "match" next to it. Offer the client-licensed original
   as an upgrade.
6. **Image generation step needs a key check and a fallback.** On this machine the image CLI had
   no key (exit 3). Add: run a 512 px dry test first; if blocked, use the orchestrator's built-in
   image tool or another provider's thread, and record which model actually produced each asset
   in `prompts.json`.
7. **Sample painted colors, label them inferred.** Hero paintings carry the emotional palette
   while the UI tokens are neutral. Add a step to sample 5 to 8 colors from hero images with a
   script and mark them inferred.
8. **Add an "intent quotes" checklist** to the team stage: name, motif, what they react against,
   who the hero is, what they never say. Podcasts with the founders were richer than press.
9. **Test by extension should name a reviewer persona.** "Would their design lead ship this?"
   works better when you write the critique as that person (here the studio's creative
   director) and as the founder, in two rounds.
10. **Output: add a contact sheet** (`assets/contact-sheet.png`) so a reader sees the brand in one
    image, and a short "taste in 3 lines" at the top of the summary for people who won't read
    further.
