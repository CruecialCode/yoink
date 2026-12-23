# Two people agree on six covers

[Pick a few sleeves.](https://cruecialcode.github.io/yoink-skills/#taste) Imagine you like large type, ivory paper and a tight crop, in that order. Would you trade the large type for **both** of the other things?

```sh
node proof/taste/replay.mjs
```

There are three decisions with two options each. That makes eight favorite covers. Each has six possible orders of importance. The interview considers all 48 combinations. It isolates 16 after five answers and the other 32 after six.

Now give the three preferences weights. With **4, 2, 1**, large type beats paper and crop together. With **4, 3, 2**, they can outvote it. These two people give identical answers to every earlier question.

The test asks the one question left out. The prediction fits all 48 strict priorities. It misses all 48 trade-offs.

A correction should have a narrow effect. There are 28 distinct pairs of covers. The replay checks all 1,344 combinations of pair and rule. For each rule the correction flips one pair and leaves the other 27 alone. If the choice changes again on fresh artwork, the skill asks before deciding that pair.

These are generated choices. The only evidence of your taste is what you choose, and another piece of art can change your mind.
