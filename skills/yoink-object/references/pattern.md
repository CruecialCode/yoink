# From an oblique view to a flat pattern

Use this for an ordinary flat sheet, folded carton blank, label or paper template. The four calibration points must be the corners of a **known physical rectangle** on the plane you trace. A perspective transform can flatten that plane. It cannot recover unknown depth, correct bowed material or remove lens distortion. See [Criminisi, Reid and Zisserman on single-view measurement](https://www.microsoft.com/en-us/research/wp-content/uploads/1999/09/Criminisi_eg1999.pdf).

## Pick points

Use the actual source pixel dimensions. Start at image top left, x positive right, y positive down. Zoom in without changing coordinate systems. If you work on a resized preview, every point including the calibration corners must use the same preview. Fit long straight edges before intersecting them to find a fuzzy corner. Pick the visible material edge, not its shadow. Note which edges you inferred.

Save a local JSON file. This synthetic example places a rectangular cut and a fold on a 160 × 100 mm calibration sheet. Numbers in point pairs are pixels. Physical sizes and tolerances are millimeters.

```json
{
  "mm": [160,100],
  "corners": [[60,30],[426.8,28],[488.3,224.7],[124.4,366.7]],
  "outline": [[107.8,53.1],[342.9,45.7],[389.9,211.7],[155.2,283.6]],
  "folds": [[[171.6,51.1],[219.8,263.8]]],
  "checks": [{"points":[[190.1,311.7],[454.9,218]],"mm":120,"tolerance":0.4}]
}
```

- Enter sheet width then height. List corners in physical order, top left, top right, bottom right, bottom left, clockwise in the image.
- Trace 3–512 straight segments in order. Do not repeat the first point. Sample curves closely enough for the intended tolerance. Keep all points inside the calibration rectangle.
- Folds are optional pairs of endpoints. Dashed lines are clipped to the cutout. Indicate which way to fold on the assembly drawing.
- Use one or more **separate** known lengths, preferably in different directions. Choose a tolerance before reading the error. A diagonal derived from the four corners tells you nothing new.

## Make and challenge the proof

From this skill's folder with Node 22+, run `node scripts/pattern.mjs photo.json proof.svg`. Omit the SVG path for measurements only. The example should give edges near 93 and 73 mm. A miss beyond any tolerance exits 1 and withholds the new file. Missing checks mark the drawing **UNCHECKED**. Invalid input or a used destination exits 2.

`maxEdgeChangeMmForOnePixel` is the largest change to an edge length when moving one coordinate of one corner or cut point by a single pixel. It is a sensitivity test. Multiple errors can add up. If one pixel already consumes the fit allowance, use a better view. A passed check near one edge cannot establish flatness everywhere.

Print at actual size on a page large enough for the drawing and margins. Disable fit-to-page. Measure the separate 50 mm bar on the physical print. Inspect short folds and curves at a second angle. Test the tightest section in the chosen stock. Preserve a distinction between the flat net, internal capacity after bending and the fit of the real object.
