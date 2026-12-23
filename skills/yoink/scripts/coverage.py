"""Inventory local product pages and check what actually made it into the study.

No network, JavaScript execution, downloaded markup in terminal messages, or
persistent signed URLs. The original bytes stay in the researcher's run.
"""
import argparse
import hashlib
import json
from html.parser import HTMLParser
from pathlib import Path
import re
import sys
from urllib.parse import parse_qs, urljoin, urlsplit


def digest(blob):
    return hashlib.sha256(blob).hexdigest()


def inside(root, name):
    if not isinstance(name, str) or not name or Path(name).is_absolute():
        raise ValueError("expected a file relative to the study")
    f = (root / name).resolve(strict=True)
    if root not in f.parents or not f.is_file():
        raise ValueError("evidence must be a regular file inside the study")
    return f


def public_url(base, address):
    # A watch URL's query identifies its film. Signed delivery parameters,
    # embedded credentials and incidental fragment values must not be saved.
    url = urlsplit(urljoin(base, address))
    if url.scheme not in ("http", "https") or not url.hostname:
        return ""
    host = url.hostname
    path = url.path
    if host in ("www.youtube.com", "youtube.com", "m.youtube.com") and path == "/watch":
        vid = parse_qs(url.query).get("v", [""])[0]
        if re.fullmatch(r"[\w-]{6,20}", vid):
            path = "/embed/" + vid
    return url.scheme + "://" + host + path


ID = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
FILM = re.compile(r"\.(?:m3u8|mpd|webm|mp4|m4v|mov)(?:$|[?#])", re.I)
PICTURE = re.compile(r"\.(?:jpe?g|avif|gif|svg|png|webp)(?:$|[?#])", re.I)
PLAYER = re.compile(r"(?:^|[-:])(?:player|video|audio)(?:$|[-:])")
INLINE = re.compile(r"""(?:https?:)?//[^\s"'<>]+?\.(?:m3u8|mpd|mp4|webm|mov)(?=[?"'\s<#]|$)""", re.I)
BINDING = re.compile(r"""["']?(playback[_-]?id|video[_-]?id|wistia[_-]?id)["']?\s*[:=]\s*["']([\w-]{4,120})["']""", re.I)


class Page(HTMLParser):
    def __init__(self, meta):
        super().__init__()
        self.meta = meta
        self.url = meta["url"]
        self.items, self.seen, self.anchors = [], set(), set()
        self.section, self.media = "", []
        self.title = None
        self.script = False

    def item(self, kind, label, tag, line=None):
        key = (self.section, kind, label)
        if not label or key in self.seen:
            return
        self.seen.add(key)
        self.items.append(dict(kind=kind, label=label, tag=tag, section=self.section,
                               line=line or self.getpos()[0]))

    def handle_starttag(self, tag, attrs):
        at = dict((k, v or "") for k, v in attrs)
        if tag == "base" and at.get("href"):
            self.url = urljoin(self.url, at["href"])
        anchor = at.get("id") or (at.get("name") if tag == "a" else "")
        if anchor:
            self.anchors.add(anchor)
            if tag in ("section", "article", "h1", "h2", "h3") or anchor in self.meta.get("anchors", []):
                self.section = anchor
                self.item("section", anchor, tag)
        if tag in ("h1", "h2", "h3", "h4"):
            self.title = (tag, [], self.getpos()[0])
        if tag in ("script", "style"):
            self.script = True
        if tag in ("video", "audio", "picture"):
            self.media.append([tag, False, self.getpos()])
        film = tag in ("iframe", "video", "audio", "embed") or bool(PLAYER.search(tag))
        if tag == "source" and self.media and self.media[-1][0] != "picture":
            film = True
        identified = False
        for k, v in attrs:
            if not v:
                continue
            if re.fullmatch(r"(?:data-)?(?:playback|video|wistia|vimeo|youtube|brightcove)[-_]?id", k, re.I):
                if re.fullmatch(r"[\w-]{3,128}", v):
                    self.item("player", k + "=" + v, tag)
                    identified = True
            if k == "style":
                for raw in re.findall(r"""url\(\s*['"]?([^'")]+)""", v):
                    self.asset(raw, tag, False)
            if k.endswith("srcset"):
                for src in v.split(","):
                    if src.strip() and not v.startswith("data:"):
                        self.asset(src.strip().split()[0], tag, False, True)
            if k in ("src", "poster", "href", "data-src", "data-url", "data", "data-lazy-src",
                     "data-video", "data-video-url", "data-background", "data-poster", "data-hls") or FILM.search(v):
                if ("video" in k or k == "data-hls") and re.fullmatch(r"[\w-]{5,128}",v):
                    self.item("player", k + "=" + v, tag)
                    identified = True
                    continue
                poster = "poster" in k
                link = self.asset(v, tag, film and not poster, tag == "img" or poster or (tag == "source" and not film))
                identified |= bool(link and not poster)
        if self.media and film and identified:
            self.media[-1][1] = True
        if film and tag != "source" and not identified and tag not in ("video", "audio"):
            self.item("unresolved", tag + " at " + str(self.getpos()), tag)

    def asset(self, value, tag, film, picture=False):
        if not value or value.startswith(("#", "data:", "blob:")):
            return False
        clean = public_url(self.url, value)
        if not clean:
            return False
        if film or FILM.search(value) or re.search(r"(?:youtu\.be/|youtube(?:-nocookie)?\.com/(?:watch|embed)|vimeo\.com/\d+)", value, re.I):
            self.item("player", clean, tag)
        elif picture or PICTURE.search(value):
            self.item("image", clean, tag)
        else:
            return False
        return True

    def handle_data(self, data):
        if self.script:
            normalized = data.replace(r"\/", "/")
            for link in INLINE.findall(normalized):
                self.asset(link, "inline", True)
            for k, vid in BINDING.findall(normalized):
                self.item("player", k + "=" + vid, "inline")
            for raw in re.findall(r"""url\(\s*['"]?([^'")]+)""", normalized):
                self.asset(raw, "style", False)
        elif self.title:
            self.title[1].append(data)

    def handle_endtag(self, tag):
        if self.media and self.media[-1][0] == tag:
            _, found, pos = self.media.pop()
            if tag != "picture" and not found:
                self.item("unresolved", tag + " at " + str(pos), tag, pos[0])
        if tag in ("script", "style"):
            self.script = False
        if self.title and tag == self.title[0]:
            name, parts, line = self.title
            self.item("heading", " ".join("".join(parts).split())[:240], name, line)
            self.title = None


def scan(root):
    config = json.loads(inside(root, "recon/source-pages.json").read_text())
    if not isinstance(config, dict) or not config.get("pages") or not isinstance(config["pages"], list):
        raise ValueError("source-pages.json needs a nonempty pages array")
    index, errors, unique = [], [], set()
    for m in config["pages"]:
        key = m["id"]
        if not ID.fullmatch(key) or key in unique:
            raise ValueError("expected distinct lowercase page ids")
        unique.add(key)
        if not public_url("", m["url"]):
            raise ValueError(key + " needs an HTTP(S) source")
        raw = inside(root, m["file"]).read_bytes()
        page = Page(m)
        page.item("page", public_url("", m["url"]), "page")
        page.feed(raw.decode("utf-8", errors="replace"))
        page.close()
        for anchor in set(m.get("anchors", [])) | {urlsplit(m["url"]).fragment}:
            if anchor and anchor not in page.anchors:
                errors.append(key + " missing requested fragment " + anchor)
        for label in m.get("claims", []):
            if not isinstance(label, str) or not label.strip():
                raise ValueError(key + " contains an empty claim")
            page.item("claim", label, "manual")
        for row in page.items:
            ident = digest(json.dumps([key, row["kind"], row["section"], row["label"]]).encode())[:14]
            row["id"] = key + "-" + ident
            row["required"] = row["kind"] != "image" or bool(m.get("images"))
        index.append(dict(id=key, sha256=digest(raw), file=m["file"], items=page.items))
    return dict(pages=index, errors=sorted(errors))


def check(root, inventory, stage):
    issues = list(inventory["errors"])
    report = {"considered": 0, "reviewed": 0, "blocked": 0, "mapped": 0, "proven": 0}
    records = {}
    if (root / "recon/source-review.json").exists():
        records = json.loads(inside(root, "recon/source-review.json").read_text())
    ledger = {}
    if stage >= 7:
        rows = json.loads(inside(root, "parity-ledger.json").read_text())["rows"]
        ledger = {r["id"]: r for r in rows}
    pending = set(records)
    files = {}

    def valid_file(binding):
        name = binding["file"]
        if name not in files:
            f = inside(root, name)
            if not f.stat().st_size:
                return False
            files[name] = digest(f.read_bytes())
        return files[name] == binding["sha256"]

    for page in inventory["pages"]:
        for item in page["items"]:
            key = item["id"]
            pending.discard(key)
            if not item["required"] and key not in records:
                continue
            report["considered"] += 1
            review = records.get(key)
            def gap(reason):
                issues.append(key + " " + reason)
            if not isinstance(review, dict):
                gap("not reviewed")
                continue
            if review.get("page_sha256") != page["sha256"]:
                gap("source changed")
                continue
            kind, note = review.get("kind"), review.get("note")
            if kind not in ("observed", "claim", "blocked", "context") or not isinstance(note, str) or len(note.split()) < 4:
                gap("needs an observation or specific reason")
                continue
            report["reviewed"] += 1
            if kind == "blocked":
                report["blocked"] += 1
                if stage >= 8:
                    gap("unverified, the source is blocked")
                continue
            if kind == "context":
                continue
            if kind == "observed" and item["kind"] in ("player", "unresolved"):
                moments = review.get("moments", [])
                if (len(moments) < 2 or any(type(x.get("t")) not in (int, float) or not 0 <= x["t"] < float("inf") for x in moments)
                    or any(b["t"] <= a["t"] for a,b in zip(moments, moments[1:]))
                    or len({x.get("sha256") for x in moments}) < 2 or not all(valid_file(x) for x in moments)):
                    gap("need distinct timed evidence in order")
                    continue
            elif item["kind"] == "image" and kind == "observed" and not valid_file(review["asset"]):
                gap("changed or missing reference image")
                continue
            if stage < 7:
                continue
            tests = review.get("checks", [])
            if not tests or any(not isinstance(c.get("expect"),str) or len(c["expect"].split()) < 4
                                or c.get("row") not in ledger for c in tests):
                gap("needs a falsifiable test tied to a ledger row")
                continue
            report["mapped"] += 1
            if stage < 8:
                continue
            if kind == "claim":
                gap("a claim alone cannot establish behavior")
                continue
            if any(ledger[c["row"]].get("status") != "matched" or
                   not ledger[c["row"]].get("clone", {}).get("evidence") for c in tests):
                gap("mapped but missing a matched row or native evidence")
                continue
            report["proven"] += 1
    issues.extend(key + " no longer in source" for key in sorted(pending))
    return dict(ok=not issues, stage=stage, counts=report, issues=issues)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["scan", "check"])
    parser.add_argument("--run", default=".")
    parser.add_argument("--stage", choices=[1, 7, 8], type=int, default=7)
    args = parser.parse_args()
    root = Path(args.run).resolve()
    result = scan(root)
    if args.action == "check":
        result = check(root, result, args.stage)
    print(json.dumps(result, ensure_ascii=False, allow_nan=False, indent=2))
    return 0 if result.get("ok", not result.get("errors")) else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError, TypeError, AttributeError, KeyError) as exc:
        print("Cannot inspect the local manifest or evidence. " + type(exc).__name__, file=sys.stderr)
        sys.exit(2)
