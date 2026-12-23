# One prompt later

[Try the four results together](https://cruecialcode.github.io/yoink-skills/#made)

What survives when you hand the work to somebody else? We saved four skills from the [live page](https://cruecialcode.github.io/yoink-skills/) and copied the prompts beside them. Each went to a separate Codex agent with the unzipped folder, a clean conversation and its own workspace. Each could build, test and revise its own work. One run per prompt tells us what was possible that time.

## [Daybreak](https://cruecialcode.github.io/yoink-skills/proof/made/daybreak.wav)

> Open the yoink-instrument folder I’ve attached. Read SKILL.md and use tone.json to write a six-note chime with this sound. Give me a WAV I can play.

Listen for two short phrases. The last note lands on the pitch of the original bar. [The original reference](../sound/) was a single strike. The agent made the WAV. We made the cassette and [worked backward from the music](https://cruecialcode.github.io/yoink-skills/proof/made/daybreak.html). Try **Just 2 & 5**.

## [The Night Train](https://cruecialcode.github.io/yoink-skills/proof/made/night-train.html)

> Open the yoink-spring folder I’ve attached. Read SKILL.md and use motion.mjs to make a card I can flick open, catch mid-flight and throw back. Give me a single HTML file that works offline.

Flick left. Tap again just after you let go. Then try holding the paper instead. A tap redirects the spring with its speed intact. Holding it kills that speed. [Why the distinction matters](../motion/)

## [Sunfade](https://cruecialcode.github.io/yoink-skills/proof/made/sunfade.html)

> Open the yoink-look folder I’ve attached. Read SKILL.md and use mix.json to make an offline photo booth. Let me drop in a photo, slide between the original and this look, and save the result as a PNG.

The agent drew a lake to try a look that started on [a flower](../color/). Use **Hold to compare** and watch the water. Try your own picture. The preview can be smaller than the file. The PNG keeps the original dimensions.

## [Low Tide](https://cruecialcode.github.io/yoink-skills/proof/made/low-tide.html)

> Open the yoink-sleeve folder I’ve attached. Read SKILL.md and decisions.json. Use cover.html to make two covers for an album called Low Tide. Give me a choice you’re still unsure about. Write down your prediction before I choose.

Try the covers before reading [the recorded prediction](prediction.json). The two options trade legibility against detail. Get close enough to see the eyes and you lose both claws.

The [sample listener](../taste/) was a simulation. Large type earned four points, ivory paper three and a close crop two. The agent got the choices and their interpretation. It did not get the scores. Its prediction is for that listener. Your pick stays in your tab.

## The six notes

At 158 and 963 milliseconds the strongest pitch comes from the preceding strike. A pitch tracker following that peak would miss the same quiet note twice.

[Play the original and the reconstruction](https://cruecialcode.github.io/yoink-skills/proof/made/daybreak.html). The browser receives the chime and [one recorded bar](../../assets/notes/strike.wav). It rebuilds that instrument, compares the start of each strike against 73 pitches and subtracts the whole matching sound, tail included. That clears the way for the next note. You can hear the result before looking at the numbers.

```sh
node proof/made/replay.mjs
node proof/made/replay.mjs --trials
```

The first command prints each pitch in semitones from the source, the start time and the relative volume. It also reports the strongest frequency in a 147 ms window starting 16 ms after each attack. Replaying the six fitted strikes leaves an error signal 68.65 dB below the chime. That measures a waveform difference. It cannot tell us what a listener can hear.

The second command composes 100 more melodies with [the sound exported by the browser](tone.json). It gives the transcriber only the mixed samples and the instrument reconstructed from the reference bar. The 556 pitches and start samples all match the generated scores. The shortest gap allowed in the generator is 85 ms. Silence returns zero notes. Noise, a half-step between keys, a simultaneous pair, a different recorded bar, a short fragment and a noisy copy each return no score.

The test assumes one known instrument with matching tuning and separate attacks. It gives no estimate of success on a live recording, chords or a mix of instruments.

---

We added a screen-reader heading to the card and adjusted the booth layout on small phones. The two HTML downloads work offline. The agent made the two cover images and the prediction. We compressed the art and built the chooser.
