# Seams

Where this clone will diverge from the source, and the restraint the divergence must keep.
Written in stage 7 from target.yaml `intent`, before any building. Mark each seam in code with a
comment tag naming its id, at the exact place the divergence plugs in.

## Seams
| id | intent | layer | where | status |
|---|---|---|---|---|
<!-- yoink:seam-rows -->

## Restraint: what the divergence must keep
<!--
One line per rule, each with a number. Derive them from taste/rules.md (its Avoid line above all)
and from the source digest's counts in taste/measure/digest.json: smallest text size, number of
text sizes, colours, bordered elements, pill shapes, shadows, animations. Y restraint measures the
clone against those counts and fails when the clone is noisier.
-->
<!-- yoink:restraint -->

## Accepted breaches
- (none)
