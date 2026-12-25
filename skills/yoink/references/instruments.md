# Make the missing detail observable

Use the lightest tool that can settle the question. Try a real read, measurement or export first. A tool can be installed, visible to the host and still unable to decode this file.

## Pick a way in

Each named companion is optional. In the full bundle, open its sibling folder and read its SKILL.md for the relevant commands. A standalone copy can use the observation in the middle column.

| What could be wrong? | How to catch it | Companion |
| --- | --- | --- |
| Nothing opens | Decode a sample or enter a disposable state in the actual host. Check permissions before changing configuration. | `yoink-setup` |
| The UI looks right at rest | Hold, reverse and cancel. Check first use, a slow response and return after a restart. Inspect the item at the receiving end. | `yoink-ui` |
| The layout only works in the screenshot | Change the text, crop and viewing distance. Find the first line break or lost focal point. | `yoink-design` |
| The endpoints match | Look at contact, deceleration, interruption and the first instant a new action works. Read timestamps even on variable-rate footage. | `yoink-motion` |
| The note sounds nearly right | Match level. Listen to attack, body, release and room separately, then in the mix. Compare another pitch. | `yoink-sound` |
| The cadence is right but the meaning went missing | Mark stresses, gaps, rhyme, breaths and shifts of address. Change a fact and see where the writer would change course. | `yoink-writing` |
| The process only works on good days | Find the rejected case that changed who acts next. Reconstruct what they knew at that instant. | `yoink-workflow` |
| A function agrees on the example | Compare results, durable state, retry and failure on identical inputs. Try one input the reference ignores. | `yoink-code` |
| The object fits in one view | Use a known dimension, predict a second view and inspect the joint under load. | `yoink-object` |
| The explanation sounds transferable | Give a fresh maker a changed case and only the explanation. | `yoink-distill` |
| You know which version is yours | Mask the labels and include a close miss. Define what would expose it. | `yoink-test` |

## When software ships in a package

Identify the edition, platform and build that produced the behavior. Start with a read-only inventory of the authorized distribution. A launcher can wrap a second app. A catalog can describe ten thousand items and install only a few. Preserve the declaring file, occurrence, direction of each reference and gaps in the search. Treat paths in a manifest as labels. Never fetch them or run unfamiliar code.

Use one declaration to predict a visible difference. A game ships separate assets for focus and eligibility. Hold the pointer still while the turn changes. Does the card stay lifted when its invitation disappears? Repeat with a different hold time. The experiment can rule out a timer while leaving the active shader unknown. For a performance claim, measure that same exchange on the actual build.

## Set up what you need

Start with the native viewer, editor or existing integration. If a missing tool changes the answer, get it from its official distribution within the user's permissions. Prefer a local install that leaves the project and host settings intact. For costs, a new account, elevated access or a transfer of private material, explain what it buys and obtain permission. Keep working on the accessible parts. Reopen the actual material after setup.

For permitted local media, [FFmpeg](https://ffmpeg.org/download.html) includes ffprobe. With Homebrew on macOS, `brew install ffmpeg` supplies both. Use a new working directory. These examples read a local clip and produce a frame and a listening copy.

```sh
ffprobe -v error -show_entries stream=codec_name,width,height,time_base,sample_rate -of json clip.mov
ffmpeg -v error -n -i clip.mov -ss 1.25 -frames:v 1 contact.png
ffmpeg -v error -n -i clip.mov -vn -c:a pcm_s24le listen.wav
```

Pick a time inside the event. Verify a detail that distinguishes adjacent states. For a canceled edit, the intermediate value must change before the original returns. Three filenames can describe the same frame. Check that the frame and audio actually contain it. For precise timing, inspect presentation timestamps in the source. A still or a re-encoded preview cannot establish the original cadence.

For a quick local demonstration from the `yoink` folder, run `node scripts/demo.mjs` with Node 22+. [Seven drawer releases](releases.json) distinguish position from momentum. To fit your own measurements, give the script a JSON file in that format. The search covers whole-percent thresholds from 1 to 100 and lookahead from 0 to 300 ms in steps of 10. A unique fit in that family still needs a fresh gesture.

## Keep the ruler apart from the part

A check that shares a step with the thing it checks shares its mistakes. A search was scored against a list of words cut by the same script that had built its dictionary. Both had lost the same names, so it scored 96 out of 100. Counted again from the raw messages it was 82. Take the expected answers from the source, by another route, before you look at a score. When a number is better than you hoped, look at how the test was made first.
