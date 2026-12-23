---
name: yoink-object
description: Reconstruct the proportions, geometry, construction and tactile choices of a physical reference such as packaging, a prop, furniture or a paper object. Use photos, measurements, sketches or a sample to make a scaled model, pattern, mockup or testable specification.
license: MIT
---

# Yoink · Objects

Pick the operation the object must survive. A paper sleeve can look exact in a photograph and still jam when someone tries to slide the book out.

## Establish scale and uncertainty

Keep source photos unchanged. Record the view, focal clues, units and a known dimension in the plane of interest. With permission, take a square-on view and an oblique view with a ruler beside the feature. Find repeated edges and symmetry. A ruler on the table cannot calibrate the top of a tall object in perspective.

Separate measured values, ratios, inferred dimensions and hidden features. Mark the last two as estimates on the drawing. If the only view is oblique, use ratios or rectify a known plane using four known corners. A single silhouette cannot establish depth or thickness. Avoid invented precision. See [NIST on measurement uncertainty](https://www.nist.gov/itl/sed/topic-areas/measurement-uncertainty).

If a 40 mm reference spans 200 pixels and a seam on the same flat face spans 315 pixels, the first estimate is 63 mm. If each span can be off by two pixels, the extreme ratios give about 62–64 mm. That range covers the stated pixel error alone. Check a second view before promising a tight fit.

## Make a scale drawing

For a flat cutout on a measured rectangle, use [the perspective drawing tool](references/pattern.md). Give it the four corners, cut path, fold lines and an independent check length. It returns dimensions and a printable SVG. The check uses a distance the tool did not use to set scale. If it fails, you get the measured error and no cut file.

For a curved or raised part, work one face at a time. Compare an orthographic silhouette with an oblique view. Identify the edge where a reflection breaks. Changing the fillet radius and changing the highlight can produce the same edge in one photograph. Move the light or use [reflected stripes](https://docs.mcneel.com/rhino/9/help/en-us/commands/zebra.htm) to separate a sharp joint, a tangent join and continuous curvature.

## Reconstruct assembly before finish

1. Sketch the outer volume from two views. Establish a common origin and principal planes. Model broad primitives and subtract gaps before adding edge rounds.
2. Look for seams, grain direction, fold radii, wall thickness, fastener positions and witness marks. Sketch two possible assembly orders. Which unseen joint or overlap would distinguish them?
3. Separate the object, its clearance and the process allowance. Measure a stack of sheets and divide by the count to estimate thin stock. Prototype the tightest section in the real material or mark it untested.
4. Match surface quality under two lighting directions. Track whether highlights move with the camera. A painted stripe and a reflection can coincide in one view.

## When two surfaces seem to be one

Take three crops in one exposure. Include a quiet patch of the base, the curved form and their junction. Follow a material feature as the object turns. Does it ride with the object, flow through it, stay fixed in the world or follow the camera? Try the geometric explanation first. A bright nail-shaped patch can survive removal of the painted highlight if the underlying mesh still has a flat plate.

Hold shape and view steady and vary one property at a time. Compare a dark liquid, a scattering one and a mirror under the same light, then switch the light. Look for shared reflections, absorption that changes with the distance through a thin lip, or grain that stays the same size on the slope. A real curved surface can have very different brightness from its base. Matching average color alone can erase the effect you are trying to preserve.

## Try the use

For a sleeve, the book is 20 mm thick. A 20 mm internal opening leaves no clearance. Make a short band in the intended stock before a full wrap. Compare a small set of extra allowances. Slide the actual book in, lift the band and remove the book repeatedly. Note snagging, looseness and wear. Choose the smallest successful allowance for that stock and retest on a second copy.

Return a dimensioned drawing, editable model or printable pattern with units, a scale check and one alternate view. Compare silhouette and landmarks at a held-out camera angle. Distinguish visual resemblance, measured fit and physical performance. Reserve structural or safety claims for qualified testing. If no prototype was made, the next useful action is the specific fit test.
