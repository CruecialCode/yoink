# Transfer a grade to a different subject

## Is a single color transform plausible?

Start with registered before and after exports of **the same frame**. Match crop, profile, alpha, transfer function and range. Normalize separately from log or HDR to the intended display space with the appropriate color management. This tool reads encoded RGB numbers. It cannot infer camera transforms or honor arbitrary embedded profiles.

Find the same input color on the subject and in the background. If it becomes two different colors, a one-to-one table cannot represent that edit. Check masks, local contrast, glow, grain, motion blur, exposure adaptation and compression. Two different photos, a shifted subject or a LUT applied on a different side of a tone map can give an impressive but misleading fit.

## Learn

Use 8-bit PNGs, up to 32 MiB and 16 megapixels each. Only pairs of opaque pixels count. Include neutrals, darks, highlights and a useful spread of colors. The fitter rejects low variation and many mismatched pairs. Passing those checks establishes neither alignment nor generalization.

```sh
node scripts/learn.mjs before.png after.png look.cube > mix.json
```

Read the command status. Shell redirection creates or truncates the JSON destination before the program runs. Use new names. The program refuses to overwrite a table.

The learner takes at most 48,000 paired samples. It reserves entire image tiles to choose among models and other tiles to estimate error. Each output channel starts as an unchanged primary. A weighted mix of red, green and blue and a straight or segmented curve can replace it. In `mix.json` each channel contains three weights, an offset and equally spaced curve values. The result is a 33 × 33 × 33 table ordered with red changing fastest. The JSON report measures the fitted function **before** table interpolation, in units of one 8-bit channel step.

- `unchanged` is the average absolute channel error of doing nothing.
- `mean`, `p95` and `worst` are absolute channel errors on the reserved pixels. A low average can hide a ruined logo or clipped reflection.
- The report refers to this pair. Color distance as seen by a person and behavior outside the observed range are separate questions.

## Try to break it

Use a second before/after pair from another scene. Only use its unedited image to make the prediction. Open the exported table in the destination software. Specify the interpolation method. Here is an [FFmpeg](https://ffmpeg.org/ffmpeg-filters.html#lut3d) proof for display RGB PNGs.

```sh
ffmpeg -n -i fresh.png -vf "format=rgb24,lut3d=look.cube:interp=trilinear,format=rgb24" proof.png
ffmpeg -n -i truth.png -i proof.png -filter_complex "[0:v]format=gbrp[a];[1:v]format=gbrp[b];[a][b]blend=all_mode=difference,lutrgb=r=val*6:g=val*6:b=val*6" residual.png
```

The second image amplifies differences sixfold. Look for spatial patterns. A bright double edge points to alignment. A whole face can reveal a mask. Smooth bands can reveal a curve or interpolation error. Compare normal-size originals too. Separately inspect neutrals, skin if present, saturated accents, gradients and the brightest reflections. For video follow the subject from shadow into light.

In the [poppy experiment](https://github.com/CruecialCode/yoink-skills/tree/main/proof/color) dark background pixels flatter the mean. Check the visible subject and colors far outside the training image as well. A chart can find errors a beautiful shot hides.
