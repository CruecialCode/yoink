#!/usr/bin/env python3
"""Check paired results offline. The second trial is the candidate."""
import argparse
from collections import Counter, defaultdict
from pathlib import Path
import sys

import run


def require(condition, message):
    if not condition:
        raise ValueError(message)


def verify(trials, reviews, guides=None):
    """Rebuild the links and votes from saved replies, including swapped labels."""
    index = {}
    if guides is None:
        skills = Path(__file__).resolve().parents[1] / "skills"
        files = [*skills.glob("*/SKILL.md"), *skills.glob("yoink/method.md")]
        texts = (f.read_text(encoding="utf-8") for f in files)
        guides = {run.digest(text): text for text in texts}
    for trial in trials:
        key = run.digest(run.render(trial))
        name = trial["case"]
        path = run.CASES / (name + ".json")
        require(path in run.CASES.glob("*.json"), "unknown case")
        contents = path.read_text(encoding="utf-8")
        require(trial["fingerprint"] == run.digest(contents), f"{name} case changed")
        require(trial["protocol"] == run.PROTOCOL, "different protocol")
        selection = trial["selection"]
        require(selection["model"] == trial["work"]["model"], "builder changed")
        case = run.read(path)
        opened = run.choose(selection["text"], list(case["sources"]))
        if all(g in guides for g in trial["guides"]):
            task, prompt = run.selection_prompt(case, [guides[g] for g in trial["guides"]])
            require(run.digest(prompt) == selection["prompt"], "selection prompt changed")
            answer = run.answer_prompt(task, case, opened)
            require(run.digest(answer) == trial["work"]["prompt"], "answer prompt changed")
        require(opened == trial["opened"], "source list changed")
        require(key not in index, "duplicate trial")
        index[key] = trial

    used, seen = set(), set()
    for review in reviews:
        require(len(review["trials"]) == 2, "expected two trials")
        pair = [index[key] for key in review["trials"]]
        used.update(review["trials"])
        for field in ("case", "fingerprint", "protocol"):
            require(pair[0][field] == pair[1][field] == review[field], f"different {field}")
        require([t["guides"] for t in pair] == review["guides"], "guide mismatch")
        require(all(t["work"]["model"] == review["builder"] for t in pair), "builder mismatch")
        calls = review["calls"]
        require(sorted(c["a"] for c in calls) == [0, 1], "missing reversed order")
        require(all(c["model"] == review["judge"] for c in calls), "judge mismatch")
        case = run.read(run.CASES / (review["case"] + ".json"))
        for c in calls:
            prompt = run.review_prompt(case, pair, c["a"])
            require(run.digest(prompt) == c["prompt"], "review prompt changed")
        votes = [run.vote(c["text"], c["a"]) for c in calls]
        require(votes == review["votes"] and run.outcome(votes) == review["outcome"], "vote mismatch")
        key = run.digest(run.render(review))
        require(key not in seen, "duplicate review")
        seen.add(key)
    require(reviews and used == set(index), "include both trial files and their reviews")
    return index


def load(files, archive=None):
    if files:
        rows = [run.read(path) for path in files]
        trials = [row for row in rows if "work" in row]
        reviews = [row for row in rows if "work" not in row]
        return verify(trials, reviews), reviews, {}, {}
    record = run.read(archive or Path(__file__).with_name("results.json"))
    guides = {run.digest(text): text for text in record["instructions"].values()}
    require({label: run.digest(text) for label, text in record["instructions"].items()}
            == record["guides"], "guide text changed")
    index = verify(record["trials"], record["reviews"], guides)
    splits = {case: group for group, cases in record["cases"].items() for case in cases}
    require(len(splits) == sum(map(len, record["cases"].values())), "case assigned more than once")
    names = {digest: name for name, digest in record["guides"].items()}
    require(len(names) == 2, "the two guide versions must differ")
    expected = Counter()
    for case, split in splits.items():
        for builder in record["builders"]:
            for judge in record["judges"]:
                expected[case, builder, judge, "unaided"] += 1
                if split == "development" and builder != judge and judge in record["builders"]:
                    expected[case, builder, judge, "previous"] += 1
    # Both critics must see the same answers. No swapping in a different
    # attempt for a second critic or for comparison with the previous guide.
    slots = {(t["case"], t["work"]["model"], tuple(t["guides"])) for t in index.values()}
    require(len(slots) == len(index), "multiple answers for a single condition")
    actual = Counter()
    for r in record["reviews"]:
        control, candidate = r["guides"]
        require(candidate == [record["guides"]["candidate"]], "wrong candidate")
        require(control in ([], [record["guides"]["previous"]]), "wrong control")
        actual[r["case"], r["builder"], r["judge"], "previous" if control else "unaided"] += 1
    require(actual == expected, "archive has missing or extra comparisons")
    return index, record["reviews"], splits, names


def timing(trial):
    """Wall time for the builder's two calls, counted once across all reviews."""
    pick, write = trial["selection"], trial["work"]

    def measure(key, *items):
        values = [item.get(key) if isinstance(item, dict) else None for item in items]
        if any(type(x) not in (int, float) or x < 0 for x in values):
            return "—"
        total = sum(values)
        return f"{total:.2f}" if key == "seconds" else str(total)

    return (measure("seconds", pick), measure("seconds", write), measure("seconds", pick, write),
            measure("total_tokens", pick.get("usage"), write.get("usage")))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", nargs="*", type=Path, help="new trial and review files, or omit for results.json")
    parser.add_argument("--archive", type=Path, help="verify a different saved results archive")
    parser.add_argument("--case", help="show the actual answers and reasons for one case")
    parser.add_argument("--models", action="store_true", help="split by builder and judge")
    parser.add_argument("--timing", action="store_true", help="show builder time and tokens per trial")
    args = parser.parse_args()
    if args.files and args.archive:
        parser.error("choose trial files or an archive")
    trials, reviews, splits, names = load(args.files, args.archive)

    def label(guides):
        return "+".join(names.get(g, g[:10]) for g in guides) or "unaided"

    counts = defaultdict(Counter)
    printed = set()
    for r in reviews:
        name = r["case"]
        if args.case and args.case != name:
            continue
        who = r["builder"] + " / " + r["judge"] if args.models else (
            "same model" if r["builder"] == r["judge"] else "other model")
        group = (splits.get(name, "new"), *map(label, r["guides"]), who)
        counts[group][r["outcome"]] += 1
        if args.case:
            for key in r["trials"]:
                if key in printed:
                    continue
                t = trials[key]
                print(f'\n{key[:10]} {r["builder"]} {label(t["guides"])}', *t["opened"], sep="\n")
                print(t["work"]["text"])
                printed.add(key)
            print(f'\n{r["judge"]} reviewed {r["trials"][0][:10]} vs {r["trials"][1][:10]}')
            for call in r["calls"]:
                print("A =", r["trials"][call["a"]][:10], call["text"])
    require(counts, "no matching comparisons")
    included = [t for t in trials.values() if not args.case or args.case == t["case"]]
    if args.timing:
        print("Set | Case | Builder | Instructions | Pick s | Write s | Total s | Reported tokens")
        for trial in included:
            name = trial["case"]
            print(splits.get(name, "new"), name, trial["work"]["model"], label(trial["guides"]),
                  *timing(trial), sep=" | ")
    long = sum(len(t["work"]["text"].split()) > 300 for t in included)
    print(f"{long} of {len(included)} answers exceeded 300 whitespace-separated words (retained).")
    print("Set | Control | Candidate | Reviewer | Wins | Losses | Ties | Unstable")
    for group, row in sorted(counts.items()):
        print(*group, *(row[key] for key in ("second", "first", "tie", "unstable")), sep=" | ")


if __name__ == "__main__":
    try:
        main()
    except (KeyError, IndexError, OSError, TypeError, ValueError) as exc:
        sys.exit(f"Cannot verify results ({type(exc).__name__}) {exc}")
