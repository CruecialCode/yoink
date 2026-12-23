[![Yoink. A raven lifts a glowing note from the water.](assets/readme.jpg)](https://cruecialcode.github.io/yoink-skills/)

# Copy anything.

Give your agent a link, a clip or a file you wish you’d made. Yoink studies how it works, makes a faithful copy and shows you where it’s still off.

[Play the glass keys](https://cruecialcode.github.io/yoink-skills/) · [Read the skill](skills/yoink/SKILL.md) · [Download the ZIP](https://github.com/CruecialCode/yoink-skills/releases/latest/download/yoink-skills.zip)

```sh
npx skills add CruecialCode/yoink-skills --skill yoink
```

Use `$yoink` in Codex or `/yoink` in Claude Code. The main skill works alone. For all 12 skills, including UI, motion and sound, replace `--skill yoink` with `--skill '*'`. The scripts use Node 22 or newer. [Install offline or upgrade.](skills/yoink-setup/references/install.md)

## Copy the part that isn’t there

Hover a stack of notifications. Move toward the bottom one. Stop in the gap.

If the gap were really empty, the stack would close. You’d spend the afternoon chasing a button.

[Emil Kowalski explains how he fixed this in Sonner.](https://emilkowal.ski/ui/building-a-toast-component) Each card reaches a little farther than you can see. Make that invisible edge too short and the stack closes. Make it too long and it eats the click on the next card.

[Try all three versions](skills/yoink-ui/references/hover.md) with `yoink-ui` and a desktop Chromium browser.

## Give it something harder

> **$yoink** Copy this deck builder. I want the lift, the tilt and the sound when I change my mind halfway through a drag. Then open the exported deck and make sure I got the right printing.

> **$yoink** I keep coming in on the hook before I know the words. Find the moment they taught me my part. Show me how to pull that off with a different verse.

> **$yoink** Just study this film. Find the people who made the puppets and tell me what I’d have to get right about the fur.

Yoink can follow [credits, interviews, help articles, release notes and arguments between fans](skills/yoink/references/sources.md) back to a decision. Ask for a study, a working copy or a reusable skill. Keep the originals and permissions straight. A single frame leaves a lot to the imagination.

| Try it on | Look for |
| --- | --- |
| [A three-second note](proof/sound/) | Most of the error in our copy is in the first 48 milliseconds. |
| [A drawer](proof/drawer/) | At the same spot, a slow pull closes it and a flick opens it. |
| [A color grade](proof/color/) | Learn it from flowers. See what happens to a fish. |
| [A lesson](proof/sana/) | The course is complete. One of the cards isn’t. |

[Find the right instrument](skills/yoink/references/instruments.md) · [Replay the studies](proof/)

## Now make it yours

> **$yoink** Show me how Sana Learn handles a course update after I finish.
>
> **$dream** Keep my completion. Make sure I don’t miss the one thing that changed.

Add [Dream](https://github.com/CruecialCode/dream) to take the copy somewhere new. Try the same course update four ways. [You passed. The ferry moved.](https://cruecialcode.github.io/dream/examples/after-class/)

[Judge a pair yourself](https://cruecialcode.github.io/yoink-skills/lab/) · [How we test and prune Yoink](lab/) · [MIT](LICENSE) · [Recording credits](proof/sound/) · [DM Sans](assets/OFL-DM-Sans.txt) · [Three.js](assets/vendor/THREE-LICENSE.txt)
