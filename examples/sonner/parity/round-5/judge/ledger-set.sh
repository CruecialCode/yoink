#!/bin/zsh
# Round 5 judge: the ledger changes, as run. cwd = the run folder.
Y() { node /Users/cruecial/.yoink/repo/scripts/yoink.mjs "$@" --run "$PWD"; }
J=parity/round-5/judge
D="2026-12-16 Judge r5"

# ---- matched
Y ledger set motion-position-switch-live-toast --status matched --judge claude-fable-5-2 \
  --evidence shot:$J/posswitch-bottom-center-100ms.source.desktop.png --evidence shot:$J/posswitch-bottom-center-100ms.clone.desktop.png \
  --evidence shot:$J/posswitch-top-left-100ms.source.desktop.png --evidence shot:$J/posswitch-top-left-100ms.clone.desktop.png \
  --evidence probe:$J/posswitch.source.desktop.json --evidence probe:$J/posswitch.clone.desktop.json \
  --evidence probe:$J/trace.pos-stack.desktop.json --evidence probe:$J/trace.pos-double.desktop.json --evidence probe:$J/trace.pos-during-enter.desktop.json \
  --note "$D MATCHED. The same three switches as round 4, frame by frame: on both sides the showing toast is at opacity 0 in the first frame after the click and the new toast rises at its final x (24, 542, 1060) with no sideways movement; the ghost and the 400ms list slide are gone. Shots 100ms after the click differ by 3 to 6 pixels of 1 of 255. Also equal: a switch with three toasts stacked, two switches 150ms apart, and a switch 100ms into an entrance (largest gap 2.2px in one frame, inside the clone-against-clone noise). One frame differs where nothing shows: with a stack, the source's outgoing toasts are 7px shorter for a single frame at opacity 0."

Y ledger set state-toast-height-subpixel --status matched --judge claude-fable-5-2 \
  --evidence shot:$J/expanded-three.source.phone.png --evidence shot:$J/expanded-three.clone.phone.png \
  --evidence shot:$J/expanded-three.source.desktop.png --evidence shot:$J/expanded-three.clone.desktop.png \
  --evidence probe:$J/leftovers.source.desktop.json --evidence probe:$J/leftovers.clone.desktop.json \
  --evidence probe:$J/leftovers.source.phone.json --evidence probe:$J/leftovers.clone.phone.json \
  --note "$D MATCHED. Three fanned-out two-line toasts: height 73.6875 and tops 802.3125, 714.625, 626.9375 on both sides at 1440; 754.3125, 666.625, 578.9375 on both at 390. The one-device-pixel edge line on phone is gone: the whole frame differs by at most 1 of 255 (1227 pixels at 2x, 67 at 1x)."

Y ledger set state-selection-highlight-banner --status matched --judge claude-fable-5-2 \
  --evidence shot:$J/selpic.source.desktop.png --evidence shot:$J/selpic.clone.desktop.png \
  --evidence shot:$J/selection-para.source.desktop.png --evidence shot:$J/selection-para.clone.desktop.png \
  --evidence probe:$J/explore2.selection.json \
  --note "$D MATCHED on what this row states: selected banner text is the system highlight (178,214,253) on both sides, page text and toast text highlight grey #dbdbdb on both (paragraph crop 0 pixels, toast crop 41 pixels of 1 of 255). The banner picture still differs along one pixel row (346 pixels, up to 104 of 255): the source highlight is 21px tall and the clone's 20px. That has a different cause, the banner text line-height, and is now its own row el-banner-text-line-height. Picture: $J/z.selpic.png."

Y ledger set state-home-banner-live-drift --status matched --judge claude-fable-5-2 \
  --evidence shot:$J/banner-live.source.desktop.png --evidence shot:$J/banner-live.clone.desktop.png \
  --evidence shot:$J/banner-live.source.phone.png --evidence shot:$J/banner-live.clone.phone.png \
  --evidence probe:$J/bannerhover.source.desktop.json --evidence probe:$J/bannerhover.clone.desktop.json \
  --note "$D still MATCHED. At 08:18Z both sides read 'Enrollment for AI for UI is open, 2 days left to enroll!' (phone: '...is open!'), 39px, same href, no close button; rest, hover and focus crops are 0 pixels apart on desktop and phone. The count in this row's title was 3 when it was written; it is computed from the clock. The source bundle (chunk 177, read 2026-12-16) has the same close time (2026-12-18T23:59:59-08:00), the same floor-days, ceil-hours-capped-at-23, ceil-minutes rule and the same 60s refresh as clone/components/banner/banner.jsx."

# ---- left built
Y ledger set motion-copy-icon-swap --status built \
  --note "$D still BUILT, one difference left. The clone now animates and its authored values equal the source's: clipboard out over 150ms ease-out to opacity 0 and scale 0.5, check in over 150ms ease-out, the same in reverse 2s later, on all six copy buttons, twelve runs a side, and a second click at 80, 300 or 1000ms restarts the 2s timer on both. What differs is when the first fade starts: 1.2 to 1.5ms after the click on the source (document.getAnimations startTime), 28.9 to 29.0ms on the clone, two frames late. So for the first 130ms the clone's clipboard is more opaque than the source's: 1.00 for 0.71 at 32ms, 0.82 for 0.56 at 47ms, 0.66 for 0.42 at 64ms, 0.51 for 0.30 at 80ms, 0.38 for 0.19 at 97ms, 0.26 for 0.10 at 113ms. The clone still swaps icons at 162ms, so it cuts its fade short at opacity 0.076, scale 0.538 (source reaches 0 and 0.5). The reverse fade starts at 2012ms for 2002 to 2003ms and is cut at opacity 0.021. Fade-ins agree to 0.02 frame for frame. Not visible by eye on a 14px icon; it is over this run's 17ms timing threshold and 0.05 curve threshold, which is why the row stays open. Likely fix: start copy-icon-out in the click handler's frame instead of after a commit and a frame. Evidence: $J/copyanim2.source.desktop.json vs copyanim2.clone.desktop.json (authored timing and post-frame samples), $J/copyswap.source.desktop.json vs copyswap.clone.desktop.json, pictures $J/z.copyanim-60.png and $J/copyanim.sheet.png (screenshot moments are approximate)."

Y ledger set el-code-token-spans --status built \
  --note "$D still BUILT, unchanged. Usage line 1 on the clone is still import | space | { | space | Toaster (54.61px at x=487.25) | , (541.86) | space | toast (39px at 557.48) | space | } (604.30) | space | from (619.92); the source is import | space | { | ' Toaster' (62.41px at 479.44) | , (541.84) | ' toast ' (54.61px at 549.66) | } (604.27) | space | from (619.89). Same 0.02 to 0.03px drift, same pixels as round 4: 71 pixels up to 58 of 255 at 1440 (s of toast, n of sonner), 417 at 390x2, 75 in the Action snippet, 41 in the Headless snippet. Needs the diff image: $J/z.code-usage.png. Evidence: $J/leftovers.source.desktop.json vs leftovers.clone.desktop.json, $J/code-usage.*.png."

Y ledger set el-footer-avatar-asset --status built \
  --note "$D still BUILT, half done. loading=lazy is now set on the clone, so the avatar loads when the source's does. The bitmap is still not the one the source serves: the source img has a srcset through its image optimiser (32px wide at 1x, 48px at 2x, q=75, decoding=async), the clone serves one 400x400 JPEG and lets the browser scale it. At 1440 (1x) all 478 avatar pixels differ, up to 10 of 255, the clone smoother; at 390 (2x) 5 pixels differ by 1. Needs an 8x zoom: $J/z.avatar-desktop.png. Correction to my round 4 note: the footer crop I called pixel-identical then (parity/round-4/judge/footer-bottom.*.png) pictured a piece of the Usage code block, not the footer, because the clip was not offset by the scroll position; this round's crop is of the footer and shows the difference ($J/footer-bottom.*.png, $J/avatar.*.png)."

Y ledger set copy-home-3-days-left-to-enroll --status built \
  --note "$D not a clone miss; the source capture is stale. screens/copy.json was captured at 07:10Z when the banner read 3 days; the count is computed from the clock and passed 3 days at 07:59:59Z, before the clone was captured at 08:10Z. At 08:18Z both sides read ', 2 days left to enroll!' and the banner crops are 0 pixels apart ($J/banner-live.*.png); the source bundle has the same close time and rounding as the clone. This string check will fail again every day until the source copy is re-captured in the same hour as the clone, or the check stops comparing the number."

# ---- new rows
Y ledger add --kind element --id el-banner-text-line-height --screen home --priority P2 --how measured --check manual \
  --title "Announcement banner text spans: line-height 21px, so each span box is 21px tall at y=9 and a text selection highlight in the banner is 21px tall" \
  --evidence probe:$J/structure.source.desktop.json --evidence shot:$J/selpic.source.desktop.png \
  --measured line_height_px=21 --measured span_y=9 --measured selection_rows=9-29 \
  --note "$D, found by selecting the banner text. Clone: line-height 20px, span boxes 20px tall at y=9.5; glyphs land on the same pixels (banner crops at rest, hover and focus are 0 pixels apart), so it shows only as a selection highlight one pixel row shorter at the top: 346 pixels along y=9, up to 104 of 255. Picture: $J/z.selpic.png. Evidence: $J/structure.source.desktop.json vs structure.clone.desktop.json (same at 390)."
Y ledger set el-banner-text-line-height --status built

Y ledger add --kind state --id state-banner-first-paint-built-count --screen home --priority P2 --how measured --check manual \
  --title "On load the banner first shows the day count baked into the server HTML at the last build ('8 days left' on 2026-12-16), then the live count on hydration: about 80ms later on a cold load, one frame on a warm one" \
  --evidence probe:$J/load.source.desktop.json --evidence "code:https://sonner.emilkowal.ski/:the detail span is keyed detail-built then detail-live and marked suppressHydrationWarning" \
  --measured cold_ms_built_text=80 --measured warm_ms_built_text=11 \
  --note "$D, found by reading the banner text every frame from navigation. Source: '..., 8 days left to enroll!' at 376ms, '2 days left' at 456ms (cold); 90ms then 101ms (warm). Clone: renders in the browser only, so there is no banner at all until 129ms (cold) or 40ms (warm) and then the live count; the built count never shows. This is a side effect of the source's static HTML and changes with every deploy of the source; whether to reproduce it or record it as a divergence is the plan's call, not the builder's miss. Evidence: $J/load.source.desktop.json vs load.clone.desktop.json."
Y ledger set state-banner-first-paint-built-count --status built

Y ledger add --kind motion --id motion-copy-icon-swap-reduced-motion --screen home --priority P2 --how measured --check behavior \
  --title "Copy buttons with prefers-reduced-motion: reduce: the icon swap still animates exactly as without it (clipboard out over 150ms to opacity 0 and scale 0.5, check in over 150ms, reversed at 2000ms)" \
  --evidence probe:$J/copyreduced.source.desktop.json \
  --measured out_ms=150 --measured in_ms=150 --measured min_scale=0.5 --measured reduced_motion_changes_it=false \
  --note "$D, found by clicking the install bar copy button with reduced motion set. Source: the same frames as the normal run (0.72 at 29ms, 0.30 at 80ms, check from 181ms, full at 313ms, back from 2013ms); toasts are instant under reduced motion on the source, this icon is not. Clone: the check is there in the first frame (15ms) and the clipboard is back in one frame at 2015ms. The clone's instant swap is a change the plan does not ask for (idealize.md: no changes; the reduced-motion complaint is marked keep). Evidence: $J/copyreduced.source.desktop.json vs copyreduced.clone.desktop.json."
Y ledger set motion-copy-icon-swap-reduced-motion --status built

# ---- corrections to evidence cited by rows matched in round 4 (crops taken after scrolling pictured the wrong region)
Y ledger set token-link-underline-colors --status matched --judge claude-fable-5-2 \
  --evidence shot:$J/hover-course-link.source.desktop.png --evidence shot:$J/hover-course-link.clone.desktop.png \
  --evidence shot:$J/hover-footer-link.source.desktop.png --evidence shot:$J/hover-footer-link.clone.desktop.png \
  --evidence probe:$J/explore.hover.json \
  --note "$D still MATCHED, evidence replaced. The round 4 hover crops cited here were taken after the page had scrolled and pictured the wrong part of the page (the clip was not offset by the scroll position); the computed colours they stood beside were right. Re-taken this round with the offset: the course link crop is 0 pixels apart on hover; the footer link crop differs only inside the 24px avatar (478 pixels, up to 10 of 255, row el-footer-avatar-asset), its text and underline are equal, and the underline colours at rest and on hover are equal in the probe."
Y ledger set state-focus-ring-links-and-copy --status matched --judge claude-fable-5-2 \
  --evidence shot:$J/focus-documentation.source.desktop.png --evidence shot:$J/focus-documentation.clone.desktop.png \
  --evidence shot:$J/focus-copy-usage.source.desktop.png --evidence shot:$J/focus-copy-usage.clone.desktop.png \
  --evidence shot:$J/focus-course.source.desktop.png --evidence shot:$J/focus-course.clone.desktop.png \
  --evidence shot:$J/focus-footer.source.desktop.png --evidence shot:$J/focus-footer.clone.desktop.png \
  --evidence shot:$J/focus.sheet.png \
  --note "$D still MATCHED, evidence completed. Of the six focus crops on round 4's sheet, three (Description, the course link, the footer link) were taken after the page had scrolled and pictured the wrong region; the Documentation and copy-button crops this row cited were right. All six re-taken with the scroll offset: each shows its ring and each pair is 0 pixels apart ($J/focus.sheet.png). 46 Tab and 3 Shift+Tab stops land on the same element with the same outline on both sides."
