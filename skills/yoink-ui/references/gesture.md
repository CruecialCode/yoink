# Find the point of commitment

Use this when a person holds an object over a destination, can change their mind and expects a consequence only after acceptance. Examples include moving a clip to another track, dropping a file into a folder and spending a resource to play a card.

## Make two predictions first

If a glow means "accepted", a change should already be visible in the destination. If it means "available", the destination should stay unchanged while held. Pick one observable value that separates those explanations. Track one object across the gesture, even when its scale, location, artwork or identifier changes.

1. Record the original state, pickup, a competing destination, the intended destination while still held, release, first accepted change and the next usable state. Take frames **during** input. A driver that serializes screenshots behind drag completion cannot show the held state. Slow the gesture for inspection and repeat at playing speed before judging timing.
2. From an equivalent starting state, release short, reverse, cancel or interrupt. Recheck the object, neighbors, cost, cursor, audio tail and the next possible action. A new prompt may own the decision after release. Find its own commit and cancel paths.
3. Follow one instance through occlusion. Check whether neighboring objects preserve a hole, close up or pivot around a stable grab point. Compare a crowded case and an edge. Distinguish the visible bounds from the actual hit region. Label a missed input as unverified until its target and consequence agree.
4. Listen to a repeat and a cancellation. Identify the sound that would lie on a rejected action. Pair impact with the affected object and any resource delta. Check speech, reduced motion, muted sound and the other participant's perspective when available. Mark mixed output and other applications. A loopback recording is a mix. Use a common clock or a recorded sync event for offset claims.
5. Remove one cue in a local example. Can a person still predict the consequence, who acts next and how to back out? Keep observations, explanations and the receiving product's rules separate.

## Check the input path

Separate the device you moved, the input the host translated it into, the cue that moved focus and the action that actually confirmed. A controller shortcut can also reach a desktop key binding. Watch for a second consequence after the first appears. If the first input armed a choice, the pointer aimed it and a key committed it, report all three. That run cannot prove release alone would commit. Try a single deliberate input before repeating a missed one, especially across prompts that reuse a key. Verify the next state before continuing. Restore any temporary per-app input changes and record the final setting.

## Check a pair

Place a JSON file beside private evidence. Run `node scripts/gesture.mjs "/path/to/pair.json"` from yoink-ui. Each row uses a relative JPEG or PNG, the earliest and latest possible observation times in milliseconds from a common origin **within that branch**, and a manually inspected value. Keep its type and units the same throughout. A timestamped video frame may use equal endpoints. Use the request and return times for an untimestamped screenshot. Do not turn polling frequency into a frame rate or a duration.

```json
{
  "field": "items in destination",
  "commit": [
    {"phase":"before","file":"a.png","ms":[0,16],"value":2},
    {"phase":"held","file":"b.png","ms":[170,195],"value":2},
    {"phase":"after","file":"c.png","ms":[340,365],"value":3}
  ],
  "cancel": [
    {"phase":"before","file":"d.png","ms":[0,19],"value":2},
    {"phase":"held","file":"e.png","ms":[180,209],"value":2},
    {"phase":"after","file":"f.png","ms":[390,411],"value":2}
  ]
}
```

Here the observed change is bounded by 170 and 365 ms. Its exact instant and the input latency are unknown. The tool checks local file headers, byte reuse, ordering and annotation consistency. It cannot see which object moved, verify intent or detect a transient change between samples. Review those frames yourself. Record the return separately even if it looks identical. One resting capture may connect the end of a canceled path to the start of the next attempt. Keep intermediate frames with the pair. If the original changes continuously, commits on press, reserves a partial cost or offers no reversal, document that behavior directly. Do not force it through this test.

## When a cost changes before the last choice

A visible deduction can still be reversible. Follow both paths one decision further. If a second prompt reserves the full cost, insert a fourth observation in **both** branches between held and after. For example, before is 7, held is 7, reserved is 3 while choosing a mode. Confirming leaves 3. Canceling restores 7. Capture the actual prompt, the restored source and the next legal move.

```json
{"phase":"reserved","file":"choosing.png","ms":[270,305],"value":3}
```

Use an independent frame for the other prompt. A held or reserved frame cannot double as another sample. The tool reports the first visible change and the restoration interval on cancellation. Both are bounds on a displayed value. To establish whether another participant could see it, check a permitted second view or an authoritative transaction trace. If the cost changes again at acceptance, track the separate changes directly.

## When the neighbor moves more than the pointer

Use a single resident with one empty place on either side. Enter from the left and find the smallest move that sends the resident to the other side. Hold each position until the layout settles. Reverse across the same boundary at least twice, then repeat from the right. Try a fast crossing that skips a place and a retreat out of the row. Record **pointer position, resident position and proposed destination** separately. A moving picture can follow you continuously while the destination changes in discrete steps.

Report the coordinate space and the conversion used by the driver. One step in a resized window sample can span multiple display pixels. A few reversals can bracket a switch. They cannot isolate the hit polygon, damping or animation duration. In a disposable example, use the layout from before pickup and give the active slot a small exit margin. Replay the same samples, then test an intentional correction outside the margin. Report both the reduced jitter and the extra movement required to correct. If relative order has no meaning, test choosing the whole row instead.

If the surface itself moves, sample a stationary control and features at several depths before attributing motion to a piece. Compare a marker to its adjacent card as well as to the window edge. Keep the area under a held pointer fixed or invert the presentation transform for hit testing. Aim again while that transform is changing.

## When several signals report one outcome

A request to play a sound, a voice admitted by the mixer and an audible sound in a recording are three different observations. Check each available boundary. Likewise a total can arrive at the correct number by combining the wrong causes. Try a hit that exceeds the remaining value, a second independent effect and a case where the recipient leaves before impact. Capture the former position before layout closes the gap. Verify that the next occupant cannot inherit the old label. On reconnect, distinguish catching up the values from performing the old action again.
