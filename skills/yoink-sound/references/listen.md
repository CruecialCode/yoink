# Listen for what gave it away

## Separate the contact, body and room

Compare two hits on the same object, or two objects struck with the same tool. A hard and soft mallet can excite the same ringing frequencies in different proportions. Change one excitation before changing the entire instrument. A new contact position may quiet one resonance and leave the pitch intact. See [the perceptual study of contact sound models](https://persianney.com/kvdoelcsubc/publications/icad02.pdf) and [Xavier Serra on modeling music with sinusoids and noise](https://mtg.upf.edu/files/publications/MSM-1997-Xserra.pdf).

| What you hear | Rival explanations | Separate them |
| --- | --- | --- |
| A shimmer after the attack | Two neighboring frequencies or an amplitude effect | Isolate one frequency band. Two stable peaks 4 Hz apart predict four beats per second in their sum. Does the pulse disappear when you isolate one? |
| A softening high end | Upper partials fade sooner, or a filter moves | Track the decay of three separated bands and compare a differently pitched note. Test fixed versus pitch-relative cutoff. |
| A tail that hangs in the air | Resonant object or reflections | Stop a test source dead. Compare several notes in one room and one note recorded close and far. What arrives a fixed time after each attack? |
| Thin mono playback | Weak body or channel cancellation | Compare left, right, sum and difference at matched gain. Check polarity and short offsets before adding bass. |
| A cue that feels late | Late onset, slow rise or playback latency | Record the triggering action and actual speaker output together. Move the transient alone before changing the envelope. |
| A mix that sounds expensive | More loudness, different arrangement or different space | Match the level on copies. Mute the busiest part, then bypass the space. Check the first bar where the vocal loses its place. |

For rich noise use a short independent excitation and a filter bank. For a moving pitch, draw the pitch trajectory separately from amplitude. For a room use an authorized impulse response or measure the early reflection spacing and energy decay across bands. Compare in context before spending time on a precise spectral match. Leave the sound's origin uncertain where several chains agree.

## Read the tools

`listen.mjs` reports sample peak and RMS relative to digital full scale, plus energy in 10 ms windows. Null windows are digital silence. Onset and end use windows within 40 dB of the loudest. Noise and pickups can shift either boundary. `dominantHz` is the strongest nonzero frequency bin near the loudest window on its stronger channel. Very short clips can return null. That peak need not be the fundamental. Check the spacing across several peaks. For programme loudness see [EBU R 128](https://tech.ebu.ch/publications/r128).

`rebuild.mjs` fits the more energetic channel. It searches the attack and sustained part separately. It fits subsequent tones to the remaining signal, dropping additions that do little. The model is deliberately sparse. Peaks closer than 87 Hz do not get independent oscillators. Noise, very low tones, overlapping notes and fast pitch changes can defeat it. A slow beat in one take can be absorbed into an envelope and recur at the wrong speed when transposed.

`residual` is remaining squared error divided by original signal energy on the fitted channel, before the difference file is attenuated. Zero is an exact match. A value of 0.5 means half the original energy remains in the error. The command warns at this boundary so you can audition a bad fit. It is an engineering warning, not a perceptual threshold.

`render.mjs` spaces 1–64 pitches 360 ms apart. Pitch numbers are semitones relative to the strike, from −36 to +36. The output is a mono 44.1 kHz WAV. Import `play(patch, rate, steps)` and `wave(samples, rate)` from `play.mjs` for other timing. Pitch changes leave the time envelope fixed. Resonances too high for the sample rate drop out.

## A test that can fail

Keep the originals intact. Align review starts and match level over the same region, then compare with the original hidden among the choices. Equal RMS is only a starting point. Use a different person where a perceptual claim matters. The [ITU listening recommendation](https://www.itu.int/rec/R-REC-BS.1116/en) explains formal hidden-reference testing. Two casual trials are a listening exercise.

In the [Yoink example](https://cruecialcode.github.io/yoink-skills/#sound) the first strong component of a recorded glockenspiel strike moves from about 1,054 Hz to 789 Hz when shifted down five semitones. A separately recorded lower bar has a component near 788 Hz. Its bright attack is different. A successful frequency prediction leaves the attack unproved.
