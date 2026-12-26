# What can't they do any more?

Use this whenever something people already use is redesigned, ported, merged or made simpler. A copy can match every screen it kept and still have lost the reason someone stayed.

## Take the inventory from the original

List what a person can do, see and be told. Read the source or the shipped build from top to bottom, then use the product. Open every menu and write its real entries. Hold each modifier. Right click. Point at things and wait. Start empty, fill it, break it, come back tomorrow. Read numbers and warnings as abilities too, with what they are worked out from. Work done from pictures or memory misses the parts that only show up in a hand.

Split a row until someone could test it alone. For a large product, divide the source between readers and give each the same columns. Have each go through their part a second time from the bottom up, looking only for what their list lacks.

**The person making the list doesn't judge it.** No row is too small, too old or too rare. “Nobody would miss it,” “the search field covers that” and “out of scope” are guesses written down as findings. They belong in a note, where the owner can read them.

## How it was found is part of what it was

Keep three facts with each row. Was it in view? How was it reached? In how many steps? A cost filter someone could see and press is a different ability from a search field that accepts `cost 3`. The first teaches. The second waits for someone who already knows.

| `seen` | It is there because |
| --- | --- |
| `view` | You can see it, as a control or as a picture you can use |
| `press` | One press opens it, behind something that shows what it holds |
| `point` | It comes up when the pointer or the focus is on the thing itself |
| `know` | You know the word, the shortcut, the right click or the gesture |
| `gone` | It isn't |

## Give every row a home

Write where each one will live before choosing a layout. Rows can share an object. A chart can show the costs, filter by them and preview a change. Merging is welcome, and the merged control has to do everything both did. Moving down the table or taking more steps counts as a loss.

Only the person who owns the product can let a row go. Put their words in `cut`. Something they said about another feature doesn't count. When they can't be asked, keep it.

To make the result calmer, count labels, boxes and duplicates, and take those out. [Dream](https://github.com/CruecialCode/dream/blob/main/skills/dream/references/surface.md) has ways to let a picture do the work of a label.

## Let the list fail the design

Keep the list as tab separated text and run the check from the installed `yoink` folder with Node 22+. It reads one local file.

```text
id	can	was_seen	was_steps	now	now_seen	now_steps	proof	cut
a1	Show only what costs 3	view	1	Press the 3 bar of the curve	view	1	curve.png	
a2	Sort by price	press	2	Type “by price”	know	1	sort.png	
a3	Hide the toolbar	view	1			gone			“Drop the hide button, I never want it back”
```

```sh
node scripts/kept.mjs abilities.tsv
```

Here `a2` fails. Sorting still works and one key is saved, yet nobody can see that it exists. `a3` passes because the owner chose it. A row without proof stays open. Exit 0 means every ability has a place that is as easy to find, takes no more steps and has been seen working.

Then test the list itself. Ask a regular to do ten [real jobs](#the-list-looks-back-jobs-look-forward) in both versions, counting steps and pauses. Ask what they can't do any more. Whatever they name that has no row is the most useful thing you will learn. Add it and look for its neighbors.

Pass the finished list on with the baseline. The next redesign starts from it.

Check the printed total against the inventory. A silent command or a file with only headings proves nothing. Open the evidence for each important action. Try it once while earlier work is still loading, then after quitting and reopening. Capture the press and its result. In a long list, verify the identity of the item that opened. A control can be visible and still move under the pointer when a background answer arrives.

For shared work, record who gets to see each result. Put a unique phrase in a private note. Reuse the work with a new group and inspect the invitation, titles, previews, comparisons and attachments from their side. Check the writer still has the private note and the original group still sees the credit on shared work. A correct list with the wrong audience fails the job.

## The list looks back. Jobs look forward.

Every row can pass while the work stays undone. In one rebuild more than nine in ten old abilities had a home, and a tester with real jobs finished 28 of 55.

Take the jobs from what users write to each other, in forums, reviews and support threads. Keep the wording, what they had in hand and what they did by hand because no tool did it. Write down the search that counts each job, and read twenty random hits to learn how many were really about it. A phrase can be common and mean something else.

Walk the most frequent ones with the writer's own kind of material. Mark each `works`, `half` or `no`. It works when a tired person gets it done without guessing. If you had to read the code to find something, it isn't there. Press on until the answer appears and check that it is true. A control with the right words on it proves that somebody wrote the words.

Turn the walks into tests in words of your own. The messages stay where you read them. No names, no links to people, no text of theirs in the project.
