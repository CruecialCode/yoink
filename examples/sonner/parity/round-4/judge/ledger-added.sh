#!/bin/bash
# Round 4 judge: differences found in use that no row covered. Source evidence on the row, the clone's value in the note.
RUN="$1"; J=parity/round-4/judge
Y() { node /Users/cruecial/.yoink/repo/scripts/yoink.mjs "$@"; }
add() { Y ledger add --run "$RUN" "$@" 2>&1 | tail -1; }
built() { local id="$1"; shift; Y ledger set "$id" --status built --run "$RUN" --note "$1" 2>&1 | tail -1; }

add --kind motion --id motion-position-switch-live-toast --screen toast --priority P1 --how measured --check behavior \
  --title "Changing the toaster position while a toast is showing: the old toast is gone from the first frame (opacity 0), and the new toast enters at its final x with no sideways movement" \
  --evidence probe:$J/posswitch.source.desktop.json --evidence shot:$J/posswitch-bottom-center-100ms.source.desktop.png --evidence shot:$J/posswitch-top-left-100ms.source.desktop.png \
  --measured old_toast_opacity_at_16ms=0 --measured new_toast_x_from_first_frame=final --measured list_slide_px=0
built motion-position-switch-live-toast "2026-12-16 Judge r4, found by pressing two position buttons within four seconds, no row covered it. Three switches traced frame by frame (bottom-right to top-left after 500ms, top-left to bottom-center after 1500ms, bottom-center to bottom-right after 2500ms). Source: the showing toast is at opacity 0 from the first frame after the click and is removed unseen; the new toast rises at its final x (24, 542, 1060) throughout. Clone: (1) the old toast jumps to the new position at opacity 1 and fades over about 200ms (1, 0.93, 0.78, 0.59, 0.42, 0.29, 0.04), so two toasts overlap on screen; (2) when the horizontal position changes the whole list slides sideways for 400ms (new toast x 715 to 542 going to bottom-center, 887 to 1060 going to bottom-right). Final state equal on both. Pictures 100ms after the click: $J/z.posswitch-bottom-center.png and $J/z.posswitch-top-left.png (source, clone, diff); 4533 pixels differ, up to 134 of 255. Evidence: $J/posswitch.source.desktop.json vs posswitch.clone.desktop.json. Likely cause: clone/components/toast/toastHost.css:27 transitions transform on the list, and the list is not remounted when position changes."

add --kind motion --id motion-copy-icon-swap --screen home --priority P1 --how measured --check behavior \
  --title "Copy buttons: on click the clipboard icon fades 1 to 0 and shrinks to 0.5 over about 150ms, then the check icon fades 0 to 1 and grows 0.5 to 1 over about 150ms; the same in reverse 2000ms later" \
  --evidence probe:$J/explore2.copyanim.json --evidence probe:$J/explore3.json --evidence shot:$J/copyanim-60.source.desktop.png --evidence shot:$J/copyanim-120.source.desktop.png \
  --measured out_ms=150 --measured in_ms=150 --measured min_scale=0.5 --measured icon_replaced_at_ms=180 --measured back_starts_ms=2000
built motion-copy-icon-swap "2026-12-16 Judge r4, found by clicking the install bar copy button, no row covered it (home.install-copied compares only the settled check icon). Source, sampled every frame on the install bar button and on the Usage code-block button: old icon opacity 1, 0.71, 0.56, 0.42, 0.30, 0.19, 0.10, 0.04, 0 with scale 1 to 0.5 by 146ms; icon replaced at about 180ms; new icon opacity 0, 0.32, 0.47, 0.60, 0.73, 0.83, 0.91, 0.97, 1 with scale 0.5 to 1 by about 330ms; the same sequence back from 2030ms to 2348ms. Clone: the icon is replaced in the first frame after the click (15ms) at opacity 1, scale 1, and replaced back at 2015ms, with no fade or scale in either direction. Picture at about 60ms and 120ms: $J/copyanim.sheet.png (source left: icon shrunk and faint; clone right: full check already). Evidence: $J/explore2.copyanim.json, $J/explore3.json key copy2."

add --kind state --id state-selection-highlight-banner --screen home --priority P2 --how measured --check manual \
  --title "Selected text in the announcement banner uses the browser's default highlight; the #dbdbdb highlight applies only inside the page wrapper" \
  --evidence shot:$J/selpic.source.desktop.png --evidence probe:$J/explore2.selection.json --evidence digest:taste/measure/styles.css:".homepage-wrapper ::selection{background:var(--gray7)}" \
  --measured banner_selection_bg=transparent-rule-absent --measured page_selection_bg=#dbdbdb
built state-selection-highlight-banner "2026-12-16 Judge r4, found by selecting from the banner into the hero. Source: the banner sits outside .homepage-wrapper, so its selected text shows the system blue highlight while the hero paragraph below shows grey #dbdbdb. Clone: ::selection is set globally in clone/src/base.css:26, so the banner text highlights grey too. Toast text, page text and code highlight the same grey on both. Picture: $J/z.selpic.png (source, clone, diff; 7033 pixels, up to 104 of 255, all in the banner line)."

add --kind element --id el-code-token-spans --screen home --priority P2 --how measured --check manual \
  --title "Code lines: a token span includes its leading space (Toaster 62.41px wide at x=479.44, toast 54.61px at x=549.66), so glyphs land on the source's sub-pixel positions" \
  --evidence probe:$J/structure.source.desktop.json --evidence shot:screens/shots/home.default.desktop.png \
  --measured toaster_span_w=62.41 --measured toast_span_w=54.61 --measured quote_span_x=658.91
built el-code-token-spans "2026-12-16 Judge r4, the only pixels over the threshold in the home stills. Clone puts each space in its own span (Toaster 54.61px at x=487.25, toast 39px at x=557.48), which moves later tokens by 0.02 to 0.03px (comma at 541.86 for 541.84, 'sonner' at 658.94 for 658.91). One or two glyphs per code block then antialias differently: 71 pixels up to 58 of 255 in the Usage block at 1440 (s of toast, n of sonner), 417 pixels on phone, 75 in the Action snippet, 41 in the Headless snippet. Not visible without the diff: $J/z.home-711.png, $J/z.home-711-n.png, $J/z.action-279.png. Evidence: $J/structure.source.desktop.json vs structure.clone.desktop.json, $J/allshots.json."

add --kind element --id el-footer-avatar-asset --screen home --priority P2 --how measured --check manual \
  --title "Footer avatar: 24x24 image with loading=lazy, the bitmap the source serves" \
  --evidence probe:$J/explore2.links.json --evidence shot:screens/shots/toast.rich-error.desktop.png \
  --measured loading=lazy --measured shown=24x24
built el-footer-avatar-asset "2026-12-16 Judge r4. Clone: the img has no loading attribute (it loads with the page; that is why home.full shows the avatar on the clone and an empty circle on the source, whose lazy image had not loaded when the full-page shot was taken) and the bitmap is a different encode of the same picture: 311 pixels differ, up to 10 of 255, in every shot where the footer shows ($J/z.avatar-desktop.png). Scrolled to the bottom by hand both sides show the avatar and the footer crop is pixel-identical at that moment ($J/footer-bottom.*.png), so nothing shows to a person. Border radius is 9999px for 50%, same circle."
Y ledger list --status built --run "$RUN"; Y ledger verify --run "$RUN" | tail -5
