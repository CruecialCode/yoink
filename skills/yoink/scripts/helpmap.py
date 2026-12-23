"""Reconcile rendered support links with sitemaps, searches and replay tests.

Offline. Input is scoped, local browser evidence. Never follows a URL, executes
a script from a page or considers a successful fetch proof of a feature.
"""
import argparse
from collections import defaultdict, deque
import hashlib
import json
from pathlib import Path
import re
import sys
import unicodedata
from urllib.parse import parse_qs, urljoin, urlsplit
from xml.etree import ElementTree


def read(base, path):
    if not isinstance(path, str) or Path(path).is_absolute():
        raise ValueError('local relative path required')
    f = (base / path).resolve(strict=True)
    if base not in f.parents or not f.is_file():
        raise ValueError('file outside study')
    return f.read_bytes()


def sha(blob):
    return hashlib.sha256(blob).hexdigest()


def load(base, path):
    return json.loads(read(base, path))


def clean(x):
    return ' '.join(unicodedata.normalize('NFKC', x.replace('\u200b', '')).split())


def text(x, words=1):
    return isinstance(x, str) and len(clean(x).split()) >= words


def array(x):
    return x if isinstance(x, list) else []


def mapping(x):
    return x if isinstance(x, dict) else {}


def ordered_table(body, table, offset):
    """Require full cells in row order. Never count 'No' inside 'Note'."""
    if not isinstance(table, list) or not table:
        return None
    matched = False
    for row in table:
        if not isinstance(row, list) or not row or not all(isinstance(c, str) for c in row):
            return None
        for cell in map(clean, row):
            if not cell:
                continue
            matched = True
            pattern = (r'(?<!\w)' if cell[0].isalnum() or cell[0] == '_' else '') + re.escape(cell)
            if cell[-1].isalnum() or cell[-1] == '_':
                pattern += r'(?!\w)'
            match = re.compile(pattern).search(body, offset)
            if not match:
                return None
            offset = match.end()
    return offset if matched else None


class SelectionError(ValueError):
    """Static, safe diagnostics. Never echo untrusted input or raw document data."""


def normalized(base, href):
    u = urlsplit(urljoin(base, href))
    if u.scheme not in ('http', 'https') or not u.hostname or u.username or u.password:
        return ''
    port = '' if u.port is None or u.port == (443 if u.scheme == 'https' else 80) else ':' + str(u.port)
    host = u.hostname + port
    path = u.path.rstrip('/') or '/'
    # A title in a numeric article slug can change while the record stays put.
    # Retain locale, collection/article distinction and any numbered pagination.
    path = re.sub(r'(/(?:articles|collections)/\d+)-[^/]+$', r'\1', path)
    page = parse_qs(u.query).get('page', [''])[0]
    return host + path + ('?page=' + page if re.fullmatch('[1-9][0-9]{0,5}', page) else '')


def sitemap(base, path):
    raw = read(base, path)
    if raw.lstrip().startswith(b'<'):
        if re.search(b'<!DOCTYPE|<!ENTITY', raw, re.I):
            raise ValueError('unexpected declarations in sitemap')
        doc = ElementTree.fromstring(raw)
        if doc.tag.split('}')[-1] != 'urlset':
            raise ValueError('supply the child sitemaps of the sitemap index')
        return [e.text for e in doc.iter() if e.tag.split('}')[-1] == 'loc']
    return json.loads(raw)


def inventory(base):
    cfg = load(base, 'recon/help-pages.json')
    roots = cfg['roots']
    if not roots or not all(isinstance(u, str) and normalized('', u) for u in roots):
        raise ValueError('expected help roots')
    prefixes = [normalized('', u).rstrip('/') for u in roots]

    def scoped(key):
        return any(key == p or key.startswith(p + '/') or key.startswith(p + '?page=') for p in prefixes)

    urls = {}
    def register(source, raw):
        key = normalized(source, raw)
        if not scoped(key):
            return ''
        u = urlsplit(urljoin(source, raw))
        absolute = u.scheme + '://' + u.netloc + u.path
        if '?page=' in key:
            absolute += key[key.index('?page='):]
        urls.setdefault(key, absolute)
        return key

    start = [register('', u) for u in roots]
    listed = {k for file in cfg.get('sitemaps', []) for u in sitemap(base, file) if (k := register('', u))}
    found = {k for u in cfg.get('search', []) if (k := register('', u))}
    pages, links, incoming = {}, defaultdict(list), defaultdict(list)
    retired, blocked = [], []
    gaps = []
    for name in sorted(cfg['captures']):
        p = load(base, name)
        key = register('', p['url'])
        wanted = register('', p.get('requested') or p['url'])
        if not key or key != wanted:
            gaps.append(name + ' reached the wrong route')
            continue
        if key in pages:
            gaps.append(name + ' duplicate page, retain one canonical capture')
            continue
        body = p['body']
        state = p.get('state', 'available')
        if state not in ('available', 'gone', 'blocked'):
            raise ValueError('unsupported state')
        if (not clean(body) and not p.get('media')) or not p.get('title') or not p.get('when'):
            gaps.append(name + ' missing rendered text, title or time')
        kind = p.get('kind') or ('root' if key in start else 'article' if p.get('article') else 'collection')
        if state != 'available':
            if not p.get('reason') or len(p['reason'].split()) < 4:
                gaps.append(name + ' needs a specific access or removal reason')
            (blocked if state == 'blocked' else retired).append(key)
        elif kind not in ('article', 'root', 'collection', 'index'):
            gaps.append(name + ' expected a collection, root, index or article')
        elif '/articles/' in key and kind != 'article':
            gaps.append(name + ' no article at this route')
        disclosures = []
        if kind == 'article' and state == 'available':
            # A route change can precede the article. Some readers also
            # render titles, menus and related links for an empty body.
            heading = clean(p.get('heading') or '')
            strict = cfg.get('renderedArticles') is True
            if strict and (not heading or heading.casefold() not in clean(p['title']).casefold()):
                gaps.append(name + ' visible article heading missing or disagrees with title')
            if strict and (not clean(body) or clean(body) == heading) and not p.get('media'):
                gaps.append(name + ' article has no rendered content')
            if strict and ('closed' not in p or 'details' not in p):
                gaps.append(name + ' missing disclosure inventory')
            if 'closed' in p and (type(p['closed']) is not int or p['closed'] != 0):
                gaps.append(name + ' unexamined closed disclosures')
            for n, detail in enumerate(p.get('details', []), 1):
                if (not isinstance(detail, list) or len(detail) != 2
                        or not all(isinstance(v, str) and clean(v) for v in detail)):
                    gaps.append(name + ' malformed disclosure %d' % n)
                    continue
                label, text = map(clean, detail)
                if label == text or text not in clean(body):
                    gaps.append(name + ' disclosure %d answer missing from reviewed body' % n)
                disclosures.append([label, text])
            cursor = 0
            if not isinstance(p.get('tables', []), list):
                gaps.append(name + ' malformed tables')
            for n, table in enumerate(array(p.get('tables')), 1):
                end = ordered_table(clean(body), table, cursor)
                if end is None:
                    gaps.append(name + ' table %d has missing or out-of-order cells in the reviewed body' % n)
                else:
                    cursor = end
        lines = [line for v in body.splitlines() if (line := clean(v))]
        media = []
        for n, (tag, _, u, *rest) in enumerate(p.get('media', []), 1):
            value = normalized(p['url'], u)
            media.append(dict(position=n, tag=tag, key=value))
        counts = re.search(r'(?m)^\s*([\d,]+)\s+articles?\s*$', body) if kind == 'collection' else None
        expected = p.get('count', int(counts[1].replace(',', '')) if counts else None)
        edges = p['all']
        for pos, (label, href, where, *other) in enumerate(edges, 1):
            dest = register(p['url'], href)
            if not dest or dest == key:
                continue
            edge = dict(to=dest, location=where, position=pos)
            links[key].append(edge)
            incoming[dest].append(dict(origin=key, location=where, position=pos))
        # A changed menu or a new image should reopen review even if prose is identical.
        content = [kind, state, clean(p['title']), lines, p.get('headings', []), p.get('tables', []), media, links[key]]
        if disclosures:
            content.append(disclosures)
        pages[key] = dict(file=name, kind=kind, state=state, when=p['when'], lines=len(lines),
                          sha256=sha(json.dumps(content, ensure_ascii=False, sort_keys=True).encode()),
                          evidence_sha256=sha(read(base, name)), media=media, expected=expected,
                          disclosures=len(disclosures))
    paths = {}
    work = deque((k, [k]) for k in start)
    while work:
        k, path = work.popleft()
        if k in paths:
            continue
        paths[k] = path
        for edge in links[k]:
            if edge['to'] not in paths:
                work.append((edge['to'], path + [edge['to']]))
    unresolved = []
    for key in sorted(urls):
        if key not in pages:
            unresolved.append(dict(key=key, url=urls[key], origins=incoming[key],
                                   listed=key in listed, search=key in found, path=paths.get(key)))
            gaps.append(key + ' unvisited')
            continue
        p = pages[key]
        p.update(edges=links[key], incoming=incoming[key], listed=key in listed,
                 search=key in found, path=paths.get(key))
        if key not in paths and key not in found and key not in listed:
            gaps.append(key + ' orphan, record discovery')
        if p['kind'] == 'collection' and p['state'] == 'available':
            # Flattened links may reappear in a child collection. Never include
            # its parent breadcrumb, article cross-links or related material.
            seen, descendants, restricted, q = set(), set(), set(), [key]
            while q:
                src = q.pop()
                if src in seen:
                    continue
                seen.add(src)
                for edge in links[src]:
                    dest = edge['to']
                    if edge['location'] in ('chrome', 'nav', 'breadcrumb', 'parent', 'footer'):
                        continue
                    target = pages.get(dest, {})
                    if target.get('state') == 'blocked':
                        restricted.add(dest)
                    if target.get('state') != 'available':
                        continue
                    if target['kind'] in ('collection', 'index'):
                        q.append(dest)
                    if target['kind'] == 'article':
                        descendants.add(dest)
            p['members'] = sorted(descendants)
            p['blocked_members'] = sorted(restricted)
            count = len(descendants) + sum(pages[k]['kind'] == 'article' for k in restricted)
            if p['expected'] is not None and count != p['expected']:
                gaps.append(key + ' lists %d, reached %d' % (p['expected'], count))
    articles = {k for k, p in pages.items() if p['kind'] == 'article' and p['state'] == 'available'}
    if not articles and not blocked:
        gaps.append('no Help articles reached from the registered sources')
    return dict(pages=pages, frontier=unresolved, issues=gaps, gone=sorted(retired), blocked=sorted(blocked),
                outside_sitemap=sorted(articles - listed), outside_tree=sorted(articles - paths.keys()),
                counts=dict(captured=len(pages), articles=len(articles),
                            edges=sum(len(v) for v in links.values()), listed=len(listed),
                            missing=len(unresolved), gone=len(retired), blocked=len(blocked)))


def inspect_images(base, data, stage, gaps, stats):
    """An img may be a whole demonstration, even with no filename suffix."""
    strict = load(base, 'recon/help-pages.json').get('renderedArticles') is True
    path = 'recon/help-images.json'
    index = mapping(load(base, path)) if (base / path).is_file() else {}
    needed = defaultdict(list)
    for page, doc in data['pages'].items():
        if doc['kind'] != 'article' or doc['state'] != 'available':
            continue
        for m in doc['media']:
            key = m['key']
            if m['tag'].lower() in ('img', 'image') and (strict or key in index or
                    re.search(r'\.(gif|apng|webp|avif)(?:\?|$)', key, re.I)):
                needed[key].append((page, m['position']))
    stats.update(images=len(needed), animations=0, limited_images=0)
    motions, invalid = defaultdict(dict), defaultdict(set)
    for key, uses in needed.items():
        def reject(problem):
            gaps.append(label + problem)
            for page, position in uses:
                invalid[page].add(position)
        image = index.get(key, {})
        label = '%s image %d' % uses[0]
        if not key or not isinstance(image, dict):
            reject(' invalid image record')
            continue
        if image.get('blocked') or image.get('partial'):
            stats['limited_images'] += 1
            reason = image.get('blocked') or image.get('partial')
            if stage >= 8 or not isinstance(reason, str) or len(reason.split()) < 3:
                reject(' incomplete image evidence')
            if image.get('blocked'):
                continue
        n = image.get('frames')
        digest = image.get('sha256')
        if (type(n) is not int or n < 1 or not isinstance(digest, str)
                or not re.fullmatch('[a-f0-9]{64}', digest)):
            reject(' missing decoded image inventory')
            continue
        if n == 1 and not image.get('partial'):
            continue
        stats['animations'] += 1
        try:
            raw = read(base, image.get('timeline'))
            rows = json.loads(raw)
            if (image.get('timeline_sha256') != sha(raw) or not isinstance(rows, list)
                    or not rows or len(rows) > n or (len(rows) < n and not image.get('partial'))):
                raise ValueError()
            offset = 0
            for i, row in enumerate(rows):
                if (not isinstance(row, dict) or row.get('i') != i or row.get('ms') != offset
                        or type(row.get('delay')) is not int or row['delay'] < 0):
                    raise ValueError()
                offset += row['delay']
        except (OSError, TypeError, ValueError):
            reject(' missing or invalid image timeline')
            continue
        for page, position in uses:
            motions[page][position] = (digest, len(rows))
    return motions, invalid


# A help paragraph can describe several independently broken actions. Keep
# separate receipts even when they legitimately share one ledger row.
EFFECTS = {
    'view': ['input', 'result'],
    'save': ['input', 'result', 'reopen'],
    'deny': ['input', 'refusal', 'unchanged'],
    'share': ['input', 'receipt', 'reopen'],
    'job': ['input', 'accepted', 'result', 'reopen'],
    'session': ['input', 'result', 'end'],
    'revoke': ['input', 'revoked', 'refusal', 'unchanged'],
}


def pinned(base, pin):
    if not isinstance(pin, dict):
        raise ValueError('missing pin')
    blob = read(base, pin.get('file'))
    if not blob or sha(blob) != pin.get('sha256'):
        raise ValueError('missing or changed artifact')
    return blob


def candidate(base, proof):
    manifest = pinned(base, proof.get('manifest'))
    build = json.loads(manifest)
    components = mapping(mapping(build).get('components'))
    if (sha(manifest) != proof.get('target') or not components
            or any(not text(k) or not isinstance(v, str) or not re.fullmatch('[a-f0-9]{64}', v)
                   for k, v in components.items()) or not isinstance(proof.get('receipts'), dict)):
        raise ValueError()
    providers = build.get('providers', {})
    if not isinstance(providers, dict) or not all(text(k) and text(v) for k, v in providers.items()):
        raise ValueError()
    return dict(proof, providers=providers)


def actor(event):
    return clean(event['actor']).casefold()


def provider_problem(base, part, events, service):
    """Tie the returned item to the actual call, including a prepared answer."""
    provided = next(e for e in events if e['event'] == 'provider')
    result = next(e for e in events if e['event'] == 'result')
    raw = json.loads(pinned(base, provided))
    def digest(value):
        return isinstance(value, str) and bool(re.fullmatch('[a-f0-9]{64}', value))
    if (raw.get('provider') != service or not digest(raw.get('request_sha256'))
            or not digest(raw.get('response_sha256')) or raw.get('live') is not True
            or raw.get('response_sha256') != result.get('response_sha256')):
        return 'link the actual provider response to the displayed result'
    if part['provider_use'] == 'prepared':
        picked = next(e for e in events if e['event'] == 'input')
        count = result.get('additional_calls')
        if (picked.get('response_sha256') != raw['response_sha256']
                or type(count) is not int or count != 0):
            return 'show the selected prepared response and zero additional calls'
    if part.get('output_media'):
        # Input support says nothing about output. A speech response may
        # become one track of a video. Follow that track to the saved copy.
        kind = part['output_media']
        reopened = next(e for e in events if e['event'] == 'reopen')
        delivery = json.loads(pinned(base, reopened.get('delivery')))
        if (raw.get('output_media') != kind or delivery.get('stream') != kind
                or not digest(raw.get('approved_sha256'))
                or next(e for e in events if e['event'] == 'input').get('approved_sha256') != raw['approved_sha256']
                or delivery.get('source_sha256') != raw['response_sha256']
                or not digest(result.get('asset_sha256'))
                or delivery.get('asset_sha256') != result['asset_sha256']
                or reopened.get('asset_sha256') != result['asset_sha256']
                or not digest(delivery.get('decoded_sha256')) or delivery.get('verified') is not True
                or (kind != 'image' and (type(delivery.get('duration_ms')) is not int or delivery['duration_ms'] < 1))):
            return 'trace the approved input and returned media to the decoded, reopened asset'
    if part.get('verified_media'):
        media = next(e for e in events if e['event'] == 'before').get('media_sha256')
        check = raw.get('verification')
        if (not digest(media) or media != raw.get('media_sha256') or not isinstance(check, dict)
                or media != check.get('media_sha256') or check.get('live') is not True
                or not digest(check.get('request_sha256')) or check['request_sha256'] == raw['request_sha256']
                or check.get('response_sha256') != raw['response_sha256'] or check.get('accepted') is not True):
            return 'check the displayed media and answer in a separate verification request'
    return ''


def receipt_problem(base, case, part, proof, ledger):
    pin = proof.get('receipts', {}).get(case)
    if not pin:
        return 'missing native evidence for this action'
    try:
        trace = json.loads(pinned(base, pin))
        if trace.get('case') != case or trace.get('target') != proof['target'] or trace.get('passed') is not True:
            return 'failed replay or different action or build'
        effect = part['effect']
        expected = EFFECTS[effect].copy()
        prepared = part.get('provider_use') == 'prepared'
        if part.get('provider') and not prepared:
            expected.insert(2 if effect in ('job', 'revoke') else 1, 'provider')
        if 'before' in part:
            expected.insert(0, 'before')
        if prepared:
            expected.insert(0, 'provider')
        events = trace['events']
        if [e['event'] for e in events] != expected:
            return 'record ' + ' → '.join(expected)
        origin = actor(next(e for e in events if e['event'] == 'input'))
        role = clean(part['role']).casefold()
        subject = clean(events[0]['object'])
        last = -1
        seen = {}
        for e in events:
            if (type(e['t']) is not int or e['t'] <= last or
                    not all(text(e[k]) for k in ('observed', 'actor', 'object')) or
                    clean(e['object']) != subject):
                return 'missing observation or wrong object or order'
            last = e['t']
            name = e['event']
            if name in ('before', 'input') and ('before' in part or 'role' in e):
                if not text(e.get('role')) or clean(e['role']).casefold() != role:
                    return 'record the acting role on the prerequisite and input'
            if name == 'provider':
                if actor(e) != origin:
                    return 'verify provider for the requesting participant'
                service = proof['providers'].get(part['provider'], part['provider'])
                if e.get('provider') != service or e.get('live') is not True:
                    return 'verify a real response from the required provider'
            elif effect == 'share' and name != 'input':
                if actor(e) == origin or actor(e) != actor(events[-1]):
                    return 'check receipt and reopen with the other participant'
            elif name == 'revoked':
                if actor(e) == origin:
                    return 'record the revocation by a separate participant'
            elif actor(e) != origin:
                return 'actor changed during replay'
            pinned(base, e)
            prior = seen.get(e['sha256'])
            if prior and (prior, name) != ('input', 'unchanged'):
                return 'capture each transition independently'
            seen[e['sha256']] = name
        if part.get('provider_use'):
            problem = provider_problem(base, part, events, service)
            if problem:
                return problem
        for label in part['rows']:
            row = ledger[label]
            if row.get('status') == 'improved' and not row.get('protected'):
                change = row.get('change')
                if isinstance(change, str) and change.startswith('ideal-'):
                    row = ledger.get(change, {})
            if row.get('status') != 'matched':
                return 'ledger row ' + label + ' is still open'
            evidence = mapping(row.get('clone')).get('evidence') or []
            if not any(isinstance(a, dict) and a.get('type') in ('trace', 'probe') and
                       text(a.get('ref')) and not Path(a['ref']).is_absolute() and
                       (base / a['ref']).resolve() == (base / pin['file']).resolve() for a in evidence):
                return 'link the replay on ledger row ' + label
    except (OSError, TypeError, KeyError, ValueError, AttributeError, RuntimeError):
        return 'invalid, missing or changed replay evidence'
    return ''


def select_page(pages, selector, kind=None):
    if not text(selector):
        raise SelectionError('missing page selector')
    key = selector.strip()
    if '/' in key:
        try:
            key = normalized('', key if '://' in key else 'https://' + key)
        except ValueError:
            key = ''
    elif re.fullmatch(r'[0-9]+-.+', key):
        key = key.split('-', 1)[0]
    options = [k for k, p in pages.items() if (k == key or k.rsplit('/', 1)[-1] == key)
               and p['state'] != 'gone' and (not kind or p['kind'] == kind)]
    if len(options) != 1:
        raise SelectionError('unknown or ambiguous ' + (kind or 'page'))
    return options[0]


def still_problem(base, part, media, images):
    """Check each referenced crop or screenshot against its source image."""
    stills = part.get('stills', [])
    if not isinstance(stills, list):
        return 'expected a list of stills'
    available = {m['position']: mapping(images.get(m['key'])) for m in media
                 if m['tag'].lower() in ('img', 'image')}
    for still in stills:
        pos = mapping(still).get('position')
        if type(pos) is not int or pos not in available:
            return 'unlinked or repeated still'
        asset = available.pop(pos)
        if (asset and (asset.get('frames') != 1 or asset.get('partial') or asset.get('blocked') or
                       still.get('source_sha256') != asset.get('sha256'))):
            return 'invalid or stale still source'
        if not text(still.get('observed')):
            return 'missing still observation'
        try:
            pinned(base, still)
        except (OSError, ValueError, RuntimeError):
            return 'missing or changed still'
    if any(a.get('frames') == 1 and not a.get('partial') and not a.get('blocked') for a in available.values()):
        return 'missing still observation'
    return ''


def video_problem(base, part, media):
    demos = {m['position'] for m in media if m['tag'].lower() in ('video', 'iframe', 'audio', 'embed', 'object')}
    clips = part.get('clips', [])
    if not isinstance(clips, list):
        return 'expected a list of clips'
    blocked = []
    for clip in clips:
        pos = mapping(clip).get('position')
        if type(pos) is not int or pos not in demos:
            return 'unlinked or repeated demo'
        demos.remove(pos)
        if 'blocked' in clip:
            if not text(clip['blocked'], 4) or 'moments' in clip:
                return 'give a specific reason in place of inaccessible moments'
            blocked.append('blocked demonstration at position %d' % pos)
            continue
        moments = array(clip.get('moments'))
        if len(moments) < 2:
            return 'inspect the start and outcome of media %d' % pos
        previous = -1
        try:
            for moment in moments:
                if (type(moment.get('ms')) is not int or moment['ms'] <= previous
                        or not text(moment.get('observed'))):
                    return 'missing or unordered demo observations'
                pinned(base, moment)
                previous = moment['ms']
            if len({m['sha256'] for m in moments}) < 2:
                return 'inspect distinct demo frames'
        except (OSError, ValueError, AttributeError, KeyError, TypeError, RuntimeError):
            return 'missing or changed demo frame'
    if demos:
        return 'inspect the start and outcome of media %d' % min(demos)
    return ', '.join(blocked)


def motion_problem(part, media, motion):
    expected = set(media).intersection(motion)
    samples = part.get('motion', [])
    if not isinstance(samples, list):
        return 'expected a list of motion comparisons'
    for sample in samples:
        pos = mapping(sample).get('position')
        if type(pos) is not int or pos not in expected:
            return 'unlinked or repeated motion comparison'
        expected.remove(pos)
        source, length = motion[pos]
        frames = array(sample.get('frames'))
        if (sample.get('sha256') != source or len(frames) != 2 or any(type(n) is not int for n in frames)
                or not 0 <= frames[0] < frames[1] < length):
            return 'invalid or stale motion comparison'
    return 'missing image interaction review' if expected else ''


def related_rows(indexed, ledger, reviews):
    """Retain the path back from a row even after a page changes."""
    files = {Path(p['file']): key for key, p in indexed.items()}
    by_page = defaultdict(set)
    for key, doc in reviews.items():
        for part in array(mapping(doc).get('parts')):
            by_page[key].update(k for k in array(mapping(part).get('rows')) if isinstance(k, str))
    for label, row in ledger.items():
        for evidence in array(mapping(row.get('source')).get('evidence')):
            ref = mapping(evidence).get('ref')
            if not text(ref) or evidence.get('type') != 'doc':
                continue
            try:
                key = files.get(Path(ref)) or select_page(indexed, ref, 'article')
            except SelectionError:
                continue
            by_page[key].add(label)
    return by_page


def members(page, key):
    if page['kind'] != 'collection' or page['state'] == 'blocked':
        return [key]
    return page.get('members', []) + page.get('blocked_members', [])


def followups(base, indexed, scope):
    """Adjacent articles can own prerequisites, exceptions and delivery rules."""
    found = {}
    for source in sorted(scope):
        if indexed[source]['kind'] != 'article':
            continue
        for direction, field, dest, locations in (
            ('outgoing', 'edges', 'to', ('body', 'related')),
            ('incoming', 'incoming', 'origin', ('body',)),
        ):
            for edge in indexed[source][field]:
                key = edge[dest]
                page = indexed.get(key)
                if (key in scope or edge['location'] not in locations or
                        (page and page['kind'] != 'article')):
                    continue
                if key not in found:
                    entry = dict(article=key, state=page['state'] if page else 'uncaptured', links=[])
                    if page and page['state'] == 'available':
                        capture = load(base, page['file'])
                        entry.update(title=clean(capture.get('heading') or capture['title']), file=page['file'])
                    found[key] = entry
                found[key]['links'].append(dict(source=source, direction=direction,
                                                location=edge['location'], position=edge['position']))
    return list(found.values())


def check(base, data, stage, args):
    gaps, stats, warnings = data['issues'].copy(), data['counts'].copy(), []
    motions, invalid = inspect_images(base, data, stage, gaps, stats)
    if stage >= 8:
        gaps.extend(k + ' remains inaccessible' for k in data['blocked'])
    if stage < 7:
        return dict(ok=not gaps, stage=stage, counts=stats, issues=gaps)
    indexed = data['pages']
    lookup = args.action == 'next' or (args.action == 'status' and stage == args.stage)

    def optional(name):
        if not (base / name).is_file():
            return {}
        try:
            obj = load(base, name)
            if isinstance(obj, dict):
                return obj
        except (ValueError, OSError, RuntimeError):
            pass
        gaps.append(name + ' must be a local JSON object')
        return {}

    reviews = optional('recon/help-review.json')
    ledger = {r['id']: r for r in array(optional('parity-ledger.json').get('rows')) if text(mapping(r).get('id'))}
    proof = optional('recon/help-proof.json') if stage == 8 else {}
    if stage == 8 and (base / 'recon/help-proof.json').is_file():
        try:
            proof = candidate(base, proof)
        except (OSError, TypeError, ValueError, RuntimeError):
            gaps.append('missing or changed candidate manifest or invalid receipt list')
            proof = {}
    images = optional('recon/help-images.json')
    pending = set(reviews)
    scope = set()
    for selector in args.article:
        scope.add(select_page(indexed, selector, 'article'))
    for selector in args.collection:
        key = select_page(indexed, selector, 'collection')
        group = members(indexed[key], key)
        if not group:
            raise SelectionError('empty or inaccessible collection')
        scope.update(group)
    if args.row and args.row not in ledger:
        raise SelectionError('unknown ledger row')
    links = followups(base, indexed, scope) if args.action == 'next' and scope else []
    extra = {item['article'] for item in links if item['state'] in ('available', 'blocked')} if args.linked else set()
    queue, cases = [], set()
    by_page = related_rows(indexed, ledger, reviews) if lookup else {}
    stats.update(mapped=0, proven=0, actions=0, executed=0, open_lines=0, open_media=0)
    focus = load(base, 'recon/help-pages.json').get('focus', [])
    priorities = {}
    if not isinstance(focus, list):
        warnings.append('focus must be a list of page selectors')
    for i, selector in enumerate(array(focus), 1):
        try:
            page = select_page(indexed, selector)
        except SelectionError:
            warnings.append('unknown or ambiguous focus entry %d' % i)
            continue
        for child in members(indexed[page], page):
            priorities.setdefault(child, len(priorities))

    def order(key):
        return (priorities.get(key, len(priorities)), key)

    for key in sorted(indexed, key=order):
        p = indexed[key]
        selected = lookup and (not scope or key in scope or key in extra)
        if p['kind'] != 'article' or p['state'] != 'available':
            if selected and p['state'] == 'blocked' and (not args.row or args.row in by_page[key]):
                queue.append(dict(kind=p['kind'], page=key, file=p['file'], reason='source blocked'))
            continue
        pending.discard(key)
        doc = mapping(reviews.get(key))
        positions = {m['position']: m for m in p['media']}
        lines, assets, tested = set(), set(), set()
        failed = bool(invalid[key])
        unproven = False
        media_errors, line_errors = set(), set()
        if selected:
            capture = load(base, p['file'])
            body = [line for v in capture['body'].splitlines() if (line := clean(v))]
            seen = sorted(by_page[key])

        def enqueue(reason, bounds=None, media=None, part=None, case=None):
            if not selected or (not reason and not args.all):
                return
            if args.row and (part and part.get('kind') in ('context', 'retired')
                             or args.row not in (seen if part is None else array(part.get('rows')))):
                return
            part = part or {}
            item = dict(kind='article', article=key, title=clean(capture.get('heading') or capture['title']),
                        file=p['file'], source=p['sha256'], reason=reason or 'checked')
            if bounds:
                item.update(lines=bounds, text='\n'.join(body[bounds[0]-1:bounds[1]]))
            if media:
                item['media'] = [dict(m, **{k: v for k, v in mapping(images.get(m['key'])).items()
                                             if k in ('sha256', 'frames', 'timeline')}) for m in media]
            if seen and not case:
                item['related_rows'] = seen
            if case:
                item['case'] = case
            item.update({k: part[k] for k in ('role', 'action', 'expect', 'rows', 'effect', 'provider', 'provider_use', 'verified_media', 'output_media', 'before', 'clips', 'motion', 'stills') if k in part})
            queue.append(item)

        stale = doc.get('sha256') != p['sha256']
        if stale:
            gaps.append(key + ' not read or content changed')
        elif not isinstance(doc.get('parts'), list):
            gaps.append(key + ' expected a list of parts')
            enqueue('expected a list of parts')
            failed = True
        for number, raw in enumerate([] if stale else array(doc.get('parts')), 1):
            part = mapping(raw)
            bounds = part.get('lines')
            labels = part.get('rows', [])
            media = part.get('media', [])
            context = part.get('kind') in ('context', 'retired')
            valids = isinstance(media, list) and all(type(n) is int and n in positions for n in media)
            valid_range = (isinstance(bounds, list) and len(bounds) == 2 and all(type(n) is int for n in bounds)
                           and 1 <= bounds[0] <= bounds[1] <= p['lines'])
            if not p['lines'] and valids and media and bounds == []:
                valid_range = True
            used = [positions[i] for i in media] if valids else []
            if (not valid_range or not valids or len(set(media)) != len(media)
                    or not text(part.get('expect'), 4) or not isinstance(labels, list) or bool(labels) == context
                    or any(not text(k) or k not in ledger for k in labels)
                    or (context and any(k in part for k in ('action', 'provider', 'effect', 'role', 'before')))
                    or (not context and (not text(part.get('role')) or not text(part.get('action'))
                                         or not text(part.get('effect')) or part['effect'] not in EFFECTS))
                    or ('before' in part and not text(part['before'], 3))
                    or ('provider' in part and not text(part['provider']))
                    or ('provider_use' in part and (not part.get('provider')
                        or part.get('effect') not in ('view', 'save', 'job', 'session')
                        or part['provider_use'] not in ('fresh', 'prepared')
                        or (part['provider_use'] == 'prepared' and part['effect'] == 'job')))
                    or ('output_media' in part and (part['output_media'] not in ('audio', 'video', 'image')
                        or not part.get('provider_use') or part.get('effect') not in ('job', 'save')))
                    or ('verified_media' in part and (part['verified_media'] is not True
                        or not part.get('before') or not part.get('provider_use')))):
                reason = 'part %d invalid range, role, action, effect, decision or ledger reference' % number
                gaps.append(key + ' ' + reason)
                failed = True
                if valid_range and bounds:
                    line_errors.update(range(bounds[0], bounds[1]+1))
                media_errors.update(m['position'] for m in used)
                enqueue(reason, bounds if valid_range else None, used, part if context or (isinstance(labels, list) and labels) else None)
                continue
            if bounds:
                lines.update(range(bounds[0], bounds[1] + 1))
            assets.update(media)
            issue = video_problem(base, part, used)
            if issue.startswith('blocked'):
                stats['blocked_demos'] = stats.get('blocked_demos', 0) + issue.count('blocked demonstration')
                if stage < 8:
                    issue = ''
            motion = motion_problem(part, media, motions[key])
            if invalid[key].intersection(media):
                issue = 'restore image evidence'
            else:
                issue = issue or motion or still_problem(base, part, used, images)
            if issue:
                gaps.append('%s part %d %s' % (key, number, issue))
                media_errors.update(media)
                failed = True
            if context:
                enqueue(issue, bounds, used, part)
                continue
            # Bind the complete test and its source material. Reordering
            # neighboring cases or re-capturing an unchanged page is harmless.
            basis = [key, p['sha256'], part, [images.get(m['key']) for m in used]]
            case = sha(json.dumps(basis, sort_keys=True, ensure_ascii=False).encode())
            if case in cases:
                gaps.append(key + ' duplicate action')
                enqueue('duplicate action', bounds, used, part)
                failed = True
                continue
            cases.add(case)
            tested.add(case)
            stats['actions'] += 1
            if stage == 8 and not issue:
                issue = receipt_problem(base, case, part, proof, ledger)
                if issue:
                    gaps.append('%s part %d %s' % (key, number, issue))
                    unproven = True
                else:
                    stats['executed'] += 1
            enqueue(issue, bounds, used, part, case)
        unseen = set(range(1, p['lines'] + 1)) - lines
        missing = positions.keys() - assets
        stats['open_lines'] += len(unseen | line_errors)
        stats['open_media'] += len(missing | media_errors | invalid[key])
        if unseen or missing:
            if not stale and (unseen - line_errors or missing - media_errors):
                gaps.append(key + ' uncovered text or media')
            failed = True
            reason = 'source changed' if stale and doc else 'inspect and split outcomes'
            for n in sorted(unseen - line_errors):
                enqueue(reason, [n, n])
            for n in sorted(missing - media_errors):
                hint = 'restore image evidence' if n in invalid[key] else ('review motion' if n in motions[key] else reason)
                enqueue(hint, media=[positions[n]])
        if not failed and not stale and not tested:
            if not text(doc.get('exclude'), 4):
                gaps.append(key + ' no action or article exclusion rationale')
                enqueue('identify each action or explain exclusion', [1, p['lines']] if p['lines'] else None)
            else:
                stats['excluded'] = stats.get('excluded', 0) + 1
        if not failed and not stale and tested:
            stats['mapped'] += 1
            if stage == 8 and not unproven:
                stats['proven'] += 1
    for key in sorted(pending):
        gaps.append(key + ' stale article review')
        if lookup and key not in indexed and not scope and (not args.row or args.row in by_page[key]):
            queue.append(dict(kind='article', article=key, reason='stale article review', related_rows=sorted(by_page[key])))
    result = dict(ok=not gaps, stage=stage, counts=stats, issues=gaps, warnings=warnings)
    if lookup:
        result['open'] = sum(e['reason'] != 'checked' for e in queue)
        if args.action == 'status':
            # Status prints only the location. Keep private text and media
            # observations in the explicit next --json command.
            first = queue[0] if queue else {}
            result['first'] = {k: first[k] for k in ('page', 'kind', 'article', 'lines') if k in first}
            if 'media' in first:
                result['first']['media'] = [{'position': m['position']} for m in first['media']]
        else:
            if extra:
                queue.sort(key=lambda item: (item.get('article') or item.get('page')) in extra)
            result['queue'] = queue
            if scope:
                result['followups'] = links
    return result


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('action', choices=['scan', 'check', 'next', 'status'])
    cli.add_argument('--run', default='.')
    cli.add_argument('--stage', choices=[1, 7, 8], type=int, default=1)
    cli.add_argument('--article', action='append', default=[])
    cli.add_argument('--collection', action='append', default=[])
    cli.add_argument('--row')
    cli.add_argument('--all', action='store_true')
    cli.add_argument('--linked', action='store_true')
    args = cli.parse_args()
    if args.linked and (args.action != 'next' or not (args.article or args.collection)):
        cli.error('--linked needs next with an article or collection')
    root = Path(args.run).resolve()
    data = inventory(root)
    if args.action == 'status':
        # All applicable milestones compare against one source graph.
        results = {n: check(root, data, n, args) for n in (1, 7, 8) if n <= args.stage}
        print(json.dumps(results, ensure_ascii=False, allow_nan=False))
        return 0
    if args.action != 'scan':
        data = check(root, data, args.stage, args)
    print(json.dumps(data, ensure_ascii=False, allow_nan=False, indent=2))
    return int(args.action != 'next' and bool(data['issues']))


if __name__ == '__main__':
    try:
        sys.exit(main())
    except SelectionError as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(2)
    except (ValueError, OSError, AttributeError, KeyError, TypeError, ElementTree.ParseError, RuntimeError) as exc:
        print('Cannot read help evidence. ' + type(exc).__name__, file=sys.stderr)
        sys.exit(2)
