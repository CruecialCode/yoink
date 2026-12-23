# The first 48 milliseconds

[One bar](../../assets/notes/strike.wav) taught the instrument to ring. We kept [a lower bar](../../assets/notes/check.wav) out of the fit.

```sh
node proof/sound/replay.mjs
node skills/yoink-sound/scripts/rebuild.mjs assets/notes/strike.wav my-instrument
```

Play `rebuilt.wav`. Then listen to `difference.wav`. That’s the sound left behind when you subtract the copy, played at half gain. For the harder test, compare `down-five.wav` to the lower bar. [Try both rounds without the labels.](https://cruecialcode.github.io/yoink-skills/#sound)

| Measurement | Copy | Recording |
| --- | ---: | ---: |
| Lower ringing tone | 789.27 Hz | 787.84 Hz |
| Strongest peak in the first 48 ms | 4,375 Hz | 4,480 Hz |

On the original three-second note, **80% of the remaining error energy falls in the first 48 milliseconds after the strike**. That short stretch takes up just 1.6% of the recording. To improve the copy, listen to the mallet hitting the bar.

The two rows ask different questions. The first shifts a measured resonance by five semitones and looks for the closest resonance of the other bar. The second analyzes the attack in the two waveforms directly, starting at 2.5% of peak. An instrument that moves every frequency by the same ratio cannot capture how each bar was cut.

For the original note, ten ringing tones scored 18.83 dB against 4.55 dB for just the strongest one. This is the ratio of signal energy to error energy. Higher means less waveform error. It says nothing on its own about whether you can hear the difference. The ten-tone description is 9,939 bytes before the final newline. The source WAV is 192,044 bytes. The page sends [the same note in lossless FLAC](../../assets/notes/strike.flac) in 69,536 bytes. The player and user interface are separate.

## How far does the technique travel?

The first set contains [95 recordings](recordings.json). We also ran [129 more](reserve.json) without retuning. Among those, all 107 hand chimes, tubular bells, vibraphone and xylophone strikes cleared the engineering check of less than half the signal energy left in the error. For ten cymbal crashes, four returned no clear note and six had weak fits. Only one of twelve claves yielded a fit.

For the larger runs, point the commands at a local copy of the [Versilian Community Sample Library](https://github.com/sgossner/VCSL/tree/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e). The manifests give the exact paths and hashes. FFmpeg decodes the first three seconds at 32 kHz in mono. Add `--rows` to inspect each recording.

```sh
node proof/sound/replay.mjs /path/to/VCSL
node proof/sound/replay.mjs /path/to/VCSL --reserve
```

The two included excerpts come from `Idiophones/Struck Idiophones/Glockenspiel` in VCSL under CC0. We used `glock_medium_C5_01.wav` and `glock_medium_G4_01.wav`, mixed to mono, resampled, trimmed, faded at the tail and raised in level. The glass keyboard is the visual instrument. The reference sound is metal.
