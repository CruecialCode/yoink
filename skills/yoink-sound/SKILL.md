---
name: yoink-sound
description: Rebuild a sound, chime, instrument, production choice or mix from a reference. Use to recover a playable instrument from one note, match a cue to an interaction, diagnose an audible difference or test whether a sound still works in a new context.
license: MIT
---

# Yoink · Sound

One hit can teach you how something rings. The second hit tells you how much you actually learned. Give the person something they can play.

## Hear the job

Use local material you have permission to study. Preserve the source, channels, timing, surrounding action and tail. Listen once at the intended level without looking at a waveform. Mark what happens in order, including the silence. A send cue may need to confirm completion while leaving the next spoken word clear. Test that word.

Decide what has to change independently. For one unchanging cue, an authorized stem may already solve it. For a new instrument, pitch must move without shortening the decay. For a mix or interior, ask what survives a different source in the same space. Do not promise a particular instrument, room or plug-in chain from a mix alone.

## Play one note back

For a ringing hit, work from this skill's directory with Node 22+. Use a fresh output folder. Give the tools a local 16-bit integer PCM WAV, mono or stereo, 8–192 kHz, up to 32 MiB. For reconstruction trim a **copy** to one note, 80 ms to 8 s including its decay. Leave a little leading silence. When needed, extract the right interval with `ffmpeg -n -ss START -i reference.mov -map 0:a:0 -t DURATION -c:a pcm_s16le note.wav`, replacing the times in seconds.

```sh
node scripts/listen.mjs note.wav
node scripts/rebuild.mjs note.wav take
node scripts/render.mjs take/tone.json take/phrase.wav 0 -5 -3 4 7 0
```

Listen to `rebuilt.wav` beside the source. Then listen to `difference.wav`, the original channel minus the synthesis at half gain. A sharp tick here suggests a missing contact. A slow pulse points toward unresolved neighboring frequencies. Diffuse sound at the end may belong to the room. Check the timing before drawing a conclusion. Tiny shifts can leave a loud difference between similar sounds.

The patch keeps ringing frequencies with changing strengths and phases. It carries no recording. Try `down-five.wav` against a real lower note that you withheld. If pitch matches but the attack gives it away, compare where the mallet hit, the balance of high partials and the length of contact. Avoid tuning the first key until every key sounds like it.

For a voice, sweep, noisy impact, room or layered mix, use [the listening bench](references/listen.md) to choose another model. It also explains the measurements and their limits. Do not treat a weak fit as a finished instrument.

## Give it back

Deliver the playable or rendered sound first. For a portable instrument include `tone.json`, `scripts/play.mjs`, `scripts/render.mjs` and the license. Include the phrase command with actual paths. Let the user change a note. For a product, also render a repeated action, a cancellation and a cue beneath speech, at its real offset.

Match level on review copies and hide their order. Include a duplicate original. Compare the first hit, tail and intended action separately. Use the intended playback device without changing system volume. Report what you actually heard, the first audible miss and what remains a measurement or a prediction. An energy score cannot establish that a listener is fooled.
