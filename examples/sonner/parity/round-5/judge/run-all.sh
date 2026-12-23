#!/bin/zsh
# Regression pass: every round 4 probe again, on both sides, one after another.
cd "${0:A:h}"
for a in bridge capture hidden observer sound sheen; do node behaviours.mjs $a > behaviours.$a.out 2>&1; done
for a in tab hover rapid resize copy snippets top select keys; do node explore.mjs $a > explore.$a.out 2>&1; done
for a in a11y links footer selection scheme reduced interrupt; do node explore2.mjs $a > explore2.$a.out 2>&1; done
for s in swap seldrag swipeout swipeout-x positions wrap recon; do node $s.mjs > $s.out 2>&1; done
node follow.mjs touch > touch.out 2>&1
for v in desktop phone; do node toaststyle.mjs $v > toaststyle.$v.out 2>&1; done
echo done > run-all.done
