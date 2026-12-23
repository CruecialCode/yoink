"""Offline protocol checks. No key, network or installed skills needed."""
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from types import SimpleNamespace
from unittest.mock import patch

import compatible
import order
import report
import run


class TrialTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        root = Path(folder.name)
        guide = root / "guide.md"
        guide.write_text("secret guide")
        source = sorted(run.CASES.glob("*.json"))[0]
        self.args = SimpleNamespace(guide=[guide], model="builder", case=source.stem,
                                    trials=[root / "first", root / "second"])
        self.case = run.read(source)
        self.fingerprint = run.digest(source.read_text(encoding="utf-8"))

    def build(self, answer):
        replies = iter(["[2,1,3,4]", answer])
        prompts = []

        def respond(args, prompt):
            prompts.append(prompt)
            return {"model": args.model, "text": next(replies), "prompt": run.digest(prompt)}

        with patch.object(run, "ask", respond):
            result = run.trial(self.args, self.case, self.fingerprint)
        for prompt in prompts:
            self.assertNotIn(self.case["judge"], prompt)
            for i, value in enumerate(self.case["sources"].values()):
                if i >= 4 or prompt == prompts[0]:
                    self.assertNotIn(value, prompt)
                else:
                    self.assertIn(value, prompt)
        return result

    def test_exposure_and_reversed_votes(self):
        guided = self.build("guided answer")
        self.args.guide = []
        plain = self.build("plain answer")
        for path, trial in zip(self.args.trials, [plain, guided]):
            run.save(path, trial)
            with self.assertRaises(FileExistsError):
                run.save(path, trial)
        self.args.model = "reviewer"

        def respond(args, prompt):
            self.assertNotIn("secret guide", prompt)
            self.assertNotIn('"model":', prompt)
            data = json.loads(prompt.split("\n", 1)[1])
            self.assertIn("judge", data["case"])
            pick = "A" if data["deliveries"]["A"]["answer"] == "guided answer" else "B"
            text = json.dumps({"pick": pick, "reason": "concrete consequence"})
            return {"model": args.model, "text": text, "prompt": run.digest(prompt)}

        for start in (0, 1):
            with patch.object(run.secrets, "randbelow", return_value=start), patch.object(run, "ask", respond):
                result = run.review(self.args, self.case, self.fingerprint)
            self.assertEqual([c["a"] for c in result["calls"]], [start, 1-start])
            self.assertEqual(result["outcome"], "second")
            report.verify([plain, guided], [result])
            result["outcome"] = "first"
            with self.assertRaisesRegex(ValueError, "vote mismatch"):
                report.verify([plain, guided], [result])

    def test_mismatched_case_or_builder_fails_before_request(self):
        one, two = self.build("one"), self.build("two")
        two["work"]["model"] = two["selection"]["model"] = "other"
        for path, row in zip(self.args.trials, [one, two]):
            run.save(path, row)
        with patch.object(run, "ask") as ask:
            with self.assertRaisesRegex(ValueError, "different case"):
                run.review(self.args, self.case, "changed")
            with self.assertRaisesRegex(ValueError, "constant"):
                run.review(self.args, self.case, self.fingerprint)
            ask.assert_not_called()

    def test_interrupted_write_can_be_retried_without_overwriting(self):
        path = self.args.trials[0]
        output = path.open("x", encoding="utf-8")
        with patch.object(Path, "open", return_value=output), patch.object(
                output, "write", side_effect=OSError("no space")), self.assertRaises(OSError):
            run.save(path, {"ok": False})
        self.assertFalse(path.exists())
        run.save(path, {"ok": True})
        with self.assertRaises(FileExistsError):
            run.save(path, {"ok": False})
        self.assertEqual(run.read(path), {"ok": True})

    def test_archives_and_both_guide_snapshots(self):
        for name in ("results.json", "first-look.json"):
            path = Path(__file__).with_name(name)
            if name == "first-look.json" and not path.exists():
                continue
            with self.subTest(name=name):
                report.load([], path)
                record = run.read(path)
                record["instructions"]["candidate"] += "!"
                with patch.object(run, "read", return_value=record), self.assertRaisesRegex(
                        ValueError, "guide text changed"):
                    report.load([], path)

    def test_catalog_positions_are_decoded_before_comparing_sets(self):
        trial = self.build("answer")
        guide = self.args.guide[0].read_text(encoding="utf-8")
        instructions = {run.digest(guide): guide}
        calls = {}
        for label, titles, prompt in order.catalogs(trial, instructions):
            chosen = [titles.index(s) + 1 for s in reversed(trial["opened"])]
            calls[label] = {"model": self.args.model, "prompt": run.digest(prompt),
                            "text": json.dumps(chosen)}
        self.assertEqual(calls["repeat"]["prompt"], trial["selection"]["prompt"])
        self.assertNotEqual(calls["reversed"]["prompt"], trial["selection"]["prompt"])
        self.assertEqual(order.compare(trial, instructions, calls), {})
        calls["repeat"]["text"] = "[2,3,4,5]"
        names = list(self.case["sources"])
        self.assertEqual(order.compare(trial, instructions, calls),
                         {"repeat": ([names[0]], [names[4]])})
        calls["repeat"]["prompt"] = calls["reversed"]["prompt"]
        with self.assertRaisesRegex(ValueError, "selection prompt"):
            order.compare(trial, instructions, calls)

    def test_saved_catalog_checks_offline(self):
        with patch.object(run, "ask") as ask, patch("sys.argv", ["order.py"]), patch("builtins.print"):
            order.main()
            ask.assert_not_called()

    def test_timing_does_not_count_missing_usage_as_free(self):
        trial = self.build("answer")
        trial["selection"].update(seconds=1.13, usage={"total_tokens": 51})
        trial["work"].update(seconds=2.04, usage={})
        self.assertEqual(report.timing(trial), ("1.13", "2.04", "3.17", "—"))
        trial["work"]["usage"] = {"total_tokens": 89}
        self.assertEqual(report.timing(trial)[3], "140")

    def test_invalid_selection(self):
        for choice in ["[1,2,3,3]", "[0,2,3,4]", "[1,2,3,5]", "[true,2,3,4]", "[1,2,3]", "{}"]:
            with self.assertRaises(ValueError):
                run.choose(choice, list("abcd"))

    def test_no_majority_by_relabeling(self):
        self.assertEqual(run.outcome(["first", "second"]), "unstable")
        self.assertEqual(run.outcome(["tie", "tie"]), "tie")
        self.assertEqual(run.outcome(["second", "tie"]), "unstable")
        self.assertEqual(run.vote('{"pick":"B","reason":"ok"}', 1), "first")
        with self.assertRaises(ValueError):
            run.vote('{"pick":"A","reason":""}', 0)

    def test_adapter_errors(self):
        self.args.adapter = Path("unused")
        with patch.object(run.subprocess, "run") as call:
            call.return_value = SimpleNamespace(returncode=1, stderr="private contents")
            with self.assertRaisesRegex(ValueError, "^adapter exited 1, no result recorded for this call$"):
                run.ask(self.args, "material")
            call.return_value = SimpleNamespace(returncode=0, stdout='{"model":"different","text":"ok"}')
            with self.assertRaisesRegex(ValueError, "model changed"):
                run.ask(self.args, "material")


class AdapterTests(unittest.TestCase):
    def test_no_unconfigured_or_remote_http(self):
        for url in ["", "http://example.org", "https://example.org/?q=test", "https://me@example.org/v1"]:
            with patch.dict(os.environ, {"EVAL_API_URL": url}, clear=True), self.assertRaises(ValueError):
                compatible.request("model", "prompt")

    def test_chat_roundtrip(self):
        body = {"model": "example", "choices": [{"finish_reason": "stop", "message": {"content": "yes"}}],
                "usage": {"total_tokens": 6, "extra": "unrelated"}}
        env = {"EVAL_API_URL": "https://example.org/v1/chat/completions"}
        with patch.dict(os.environ, env, clear=True), patch.object(compatible, "HTTPSConnection") as factory:
            client = factory.return_value
            response = io.BytesIO(json.dumps(body).encode())
            response.status = 200
            client.getresponse.return_value = response
            result = compatible.request("example", "my prompt")
            sent = json.loads(client.request.call_args.kwargs["body"])
            self.assertEqual(sent["messages"], [{"role": "user", "content": "my prompt"}])
            self.assertEqual(result, {"model": "example", "text": "yes", "usage": {"total_tokens": 6}})
            client.close.assert_called_once()


if __name__ == "__main__":
    unittest.main()
