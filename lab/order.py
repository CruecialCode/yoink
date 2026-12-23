#!/usr/bin/env python3
"""Would a builder choose the same four sources if we reversed the catalog?"""
import argparse
from collections import Counter
from pathlib import Path
import subprocess
import sys

import report
import run


def catalogs(trial, instructions):
    case = run.read(run.CASES / (trial["case"] + ".json"))
    guides = [instructions[digest] for digest in trial["guides"]]
    reverse = dict(reversed(case["sources"].items()))
    for label, sources in (("reversed", reverse), ("repeat", case["sources"])):
        _, prompt = run.selection_prompt({**case, "sources": sources}, guides)
        yield label, list(sources), prompt


def compare(trial, instructions, calls):
    report.require(set(calls) == {"repeat", "reversed"}, "expected both catalogs")
    changes = {}
    for label, titles, prompt in catalogs(trial, instructions):
        call = calls[label]
        report.require(run.digest(prompt) == call["prompt"], "changed selection prompt")
        report.require(trial["work"]["model"] == call["model"], "changed builder")
        first = set(trial["opened"])
        second = set(run.choose(call["text"], titles))
        if first != second:
            changes[label] = (sorted(first - second), sorted(second - first))
    return changes


def show(rows, trials, instructions, groups):
    report.require(set(rows) == set(trials), "missing or unexpected selection")
    total, changed = Counter(), Counter()
    for key, trial in trials.items():
        name = trial["case"]
        group = groups[name]
        total[group] += 1
        changes = compare(trial, instructions, rows[key])
        print(name, trial["work"]["model"], "guided" if trial["guides"] else "unaided", key)
        for label, (dropped, added) in changes.items():
            changed[group, label] += 1
            print(f"  {label} dropped", *dropped, sep="  ")
            print(f"  {label} added", *added, sep="  ")
    for group, count in sorted(total.items()):
        for label in ("reversed", "repeat"):
            same = count - changed[group, label]
            print(f"{group} {label} · {same} of {count} retained the same four titles.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--trial", help="full trial hash for two new selections")
    parser.add_argument("--adapter", type=Path, help="trusted executable for live calls")
    parser.add_argument("--out", type=Path, help="new output file for the two selections")
    args = parser.parse_args()
    index, _, groups, _ = report.load([])
    trials = {k: t for k, t in index.items() if groups[t["case"]] in ("fresh", "replay")}
    texts = run.read(Path(__file__).with_name("results.json"))["instructions"]
    instructions = {run.digest(text): text for text in texts.values()}
    if not any((args.trial, args.adapter, args.out)):
        show(run.read(Path(__file__).with_name("order.json")), trials, instructions, groups)
        return

    if not (args.trial in trials and args.adapter and args.out):
        parser.error("live runs require a listed --trial, --adapter and --out")
    if args.out.exists() or args.out.is_symlink() or not args.out.parent.is_dir():
        parser.error("choose a new file in an existing directory")
    trial = trials[args.trial]
    args.model = trial["work"]["model"]
    rows = {args.trial: {key: run.ask(args, prompt)
                         for key, _, prompt in catalogs(trial, instructions)}}
    show(rows, {args.trial: trial}, instructions, groups)
    run.save(args.out, rows)


if __name__ == "__main__":
    try:
        main()
    except (KeyError, OSError, TypeError, ValueError, subprocess.TimeoutExpired) as exc:
        sys.exit(str(exc))
