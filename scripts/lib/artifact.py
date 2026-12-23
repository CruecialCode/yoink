"""Inspect a local distribution as data. No extraction or execution, no network.

Parsers emit records and references, never payloads. A label in a catalog is
not a filesystem path. Reading it must work even if its asset is not installed.
"""
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import stat
import struct
import sys
import zipfile
from xml.parsers.expat import ExpatError
from collections import Counter

MIB = 1 << 20
ARCHIVES = ('.zip', '.ipa', '.apk', '.aab', '.apks', '.msix', '.appx', '.jar')
PRIVATE = re.compile(r'(?i)^(?:\.git|\.env(?:\..*)?|.*\.(?:p8|pem|key|p12|pfx|har|keychain(?:-db)?)|'
                     r'(?:cookies|storage-state).*\.json|.*(?:local|session)-storage.*)$')
IDENTITY = ('CFBundleIdentifier', 'CFBundleShortVersionString', 'CFBundleVersion',
            'MinimumOSVersion', 'LSMinimumSystemVersion', 'CFBundleExecutable')
BAD = re.compile(r'[\x00-\x1f\x7f-\x9f\ud800-\udfff\u202a-\u202e\u2066-\u2069\\?#:]')


def safe(name):
    return (isinstance(name, str) and 0 < len(name) <= 700 and not BAD.search(name)
            and all(part not in ('', '.', '..') and not PRIVATE.fullmatch(part) for part in name.split('/')))


def label(name):
    # A build machine prefix in a sidecar carries no information about a
    # dependency. Keep only the part rooted in the logical package.
    if not isinstance(name, str) or len(name) > 2048:
        return None
    name = name.replace('\\', '/')
    if re.match(r'^(?:[A-Za-z]:)?/', name):
        match = re.search(r'/(bundledassets|Assets)/', name)
        if not match:
            return None
        name = name[match.start() + 1:]
    # Numbered artwork often contains a literal "#1" before the extension.
    # Continue rejecting arbitrary query fragments and URI-like references.
    return name if safe(re.sub(r'(?<=\w)#(?=\d+\.)', '_', name)) else None


def signature(header):
    # Signatures identify likely readers. Even a matching signature can
    # precede a truncated file. Do not read arbitrary strings from binaries.
    for prefix, kind in ((b'UnityFS\0', 'UnityFS'), (b'UnityWeb\0', 'UnityWeb'),
                         (b'\x7fELF', 'ELF'), (b'dex\n', 'DEX'), (b'\0asm', 'WASM'),
                         (b'MTLB', 'Metal'), (b'SQLite format 3\0', 'SQLite'),
                         (b'bplist00', 'binary-plist'), (b'PK\x03\x04', 'ZIP'),
                         (b'OggS', 'Ogg'), (b'\x89PNG\r\n\x1a\n', 'PNG')):
        if header.startswith(prefix):
            return kind
    if header[:4].hex() in ('cffaedfe', 'cefaedfe', 'feedface', 'feedfacf'):
        return 'Mach-O'
    if header[:2] == b'MZ':
        return 'MZ'
    return None


def zip_directory(file, size):
    # zipfile constructs all ZipInfo objects eagerly. Bound the central
    # directory itself first. Reject ZIP64 and split/ambiguous directories
    # instead of trusting a member count from an unverified footer.
    if size < 22:
        raise ValueError()
    start = max(0, size - 65557)
    file.seek(start)
    tail = file.read(65557)
    pos = tail.rfind(b'PK\x05\x06')
    if pos < 0 or pos + 22 > len(tail):
        raise ValueError()
    disk, main, here, total, length, offset, comment = struct.unpack_from('<4H2LH', tail, pos + 4)
    if (disk or main or here != total or total == 65535 or length > 4 * MIB
            or pos + 22 + comment != len(tail) or offset + length != start + pos):
        raise ValueError()
    # Reject a ZIP64 locator even in mixed directories before zipfile
    # can process extended offsets from it.
    if start + pos >= 20:
        file.seek(start + pos - 20)
        if file.read(4) == b'PK\x06\x07':
            raise ValueError()
    return length, total


def members(file, size):
    length, total = zip_directory(file, size)
    with zipfile.ZipFile(file) as archive:
        if archive.start_dir + length > size or len(archive.filelist) != total:
            raise ValueError()
        for index, info in enumerate(archive.filelist):
            if info.filename.endswith('/'):
                continue
            if (not safe(info.orig_filename) or info.orig_filename != info.filename or
                    stat.S_ISLNK(info.external_attr >> 16)):
                yield None
                continue
            yield dict(kind='member', path=info.filename, ordinal=index, size=info.file_size,
                       packed=info.compress_size, encrypted=bool(info.flag_bits & 1))


def identity(blob):
    data = plistlib.loads(blob)
    if not isinstance(data, dict):
        raise ValueError()
    return {key: data[key] for key in IDENTITY
            if isinstance(data.get(key), str) and re.fullmatch(r'[\w. +()-]{1,128}', data[key])}


def sidecar(lines):
    # Unity folds long plain scalars at a space. A continuation still
    # belongs to the preceding asset. Never stop a gallery at that point.
    fields = {}
    current = None
    indent = 0
    for line in lines:
        value = line.strip()
        if not value:
            continue
        level = len(line) - len(line.lstrip(' '))
        if current and fields[current] and level >= indent + 2:
            fields[current][-1].append(value)
            continue
        if current and value.startswith('- '):
            if fields[current] and level != indent:
                raise ValueError()
            fields[current].append([value[2:].strip()])
            indent = level
            continue
        if current and (level or not fields[current]):
            raise ValueError()
        current = None
        if not level and value in ('Assets:', 'Dependencies:', 'Assets: []', 'Dependencies: []'):
            key = value.split(':')[0]
            if key in fields:
                raise ValueError()
            fields[key] = []
            if not value.endswith('[]'):
                current = key
    if 'Assets' not in fields or 'Dependencies' not in fields or (current and not fields[current]):
        raise ValueError()
    return {key: [' '.join(parts) for parts in values] for key, values in fields.items()}


def build_index(lines):
    # The build index and the runtime JSON catalog are independent sources.
    # Verify the full index grammar first so truncated input cannot silently
    # produce a complete-looking prefix of entries.
    start = lines.index('AssetBundleManifest:') + 1
    if lines[start] != '  AssetBundleInfos:':
        raise ValueError()
    entries = []
    pos = start + 1
    while pos < len(lines):
        if not lines[pos].strip():
            pos += 1
            continue
        if lines[pos] != f'    Info_{len(entries)}:' or not lines[pos + 1].startswith('      Name: '):
            raise ValueError()
        name = lines[pos + 1].split(': ', 1)[1]
        header = lines[pos + 2]
        pos += 3
        deps = []
        if header == '      Dependencies:':
            while pos < len(lines) and lines[pos].startswith(f'        Dependency_{len(deps)}: '):
                deps.append(lines[pos].split(': ', 1)[1])
                pos += 1
            if not deps:
                raise ValueError()
        elif header != '      Dependencies: {}':
            raise ValueError()
        entries.append((name, deps))
    return entries


class Scan:
    def __init__(self, max_files, max_mib, assets_like=''):
        self.max_files = max_files
        self.remaining = max_mib * MIB
        self.policy = dict(max_files=max_files, max_mib=max_mib)
        self.assets_like = assets_like.casefold()
        if assets_like:
            self.policy['assets_like'] = assets_like
        self.rows = []
        self.omitted = Counter()
        self.entries = self.labels = self.chars = 0

    def add(self, kind, path, **values):
        if len(self.rows) >= 100000 or self.chars + len(path) > 16 * MIB:
            self.omitted['row_budget'] += 1
            return None
        self.chars += len(path)
        record = dict(row=len(self.rows) + 1, kind=kind, path=path, **values)
        self.rows.append(record)
        return record

    def dependencies(self, row, names):
        if not isinstance(names, list):
            self.omitted['invalid_list'] += 1
            return
        row['dependencies'] = []
        for name in names:
            ref = label(name)
            if not ref:
                self.omitted['invalid_label'] += 1
                row['incomplete_dependencies'] = True
            elif self.labels >= 250000 or self.chars + len(ref) > 16 * MIB:
                self.omitted['dependency_budget'] += 1
                row['incomplete_dependencies'] = True
                break
            else:
                self.labels += 1
                self.chars += len(ref)
                row['dependencies'].append(ref)

    def catalog(self, owner, blob):
        table = json.loads(blob)
        if not isinstance(table, dict) or not isinstance(table.get('Infos'), list):
            raise ValueError()
        owner['declared'] = len(table['Infos'])
        for index, item in enumerate(table['Infos']):
            key = label(item.get('Path')) if isinstance(item, dict) else None
            if not key:
                self.omitted['invalid_bundle'] += 1
                continue
            row = self.add('bundle', key, owner=owner['row'], ordinal=index)
            if row is None:
                break
            n = item.get('Size')
            if type(n) is int and 0 <= n < 2**53:
                row['size'] = n
            self.dependencies(row, item.get('AllDependencies'))

    def manifest(self, owner, blob):
        lines = blob.decode('utf-8-sig').splitlines()
        if 'AssetBundleManifest:' in lines:
            entries = build_index(lines)
            owner['declared'] = len(entries)
            for index, (name, deps) in enumerate(entries):
                key = label(name)
                if not key:
                    self.omitted['invalid_bundle'] += 1
                    continue
                row = self.add('index', key, owner=owner['row'], ordinal=index)
                if row is None:
                    break
                self.dependencies(row, deps)
            return
        fields = sidecar(lines)
        owner['declared'] = len(fields['Assets'])
        self.dependencies(owner, fields['Dependencies'])
        for index, name in enumerate(fields['Assets']):
            asset = label(name)
            if not asset:
                self.omitted['invalid_label'] += 1
            elif self.assets_like and self.assets_like not in asset.casefold():
                self.omitted['filtered_assets'] += 1
            elif not self.add('asset', asset, owner=owner['row'], ordinal=index):
                break

    def decode(self, row, file, blob):
        name = row['path'].lower().split('/')[-1]
        if name == 'info.plist':
            row['identity'] = identity(blob)
        elif name == 'bundledassets.json':
            self.catalog(row, blob)
        elif name.endswith('.manifest'):
            self.manifest(row, blob)
        elif name.endswith(ARCHIVES) or row.get('signature') == 'ZIP':
            n = 0
            for member in members(file, row['size']):
                if member is None:
                    self.omitted['unsafe_member'] += 1
                elif self.add(owner=row['row'], **member) is None:
                    break
                else:
                    n += 1
            row['members'] = n

    def inspect(self, root, row, original):
        size = row['size']
        if size > self.remaining:
            self.omitted['byte_budget'] += 1
            return
        self.remaining -= size
        name = row['path'].lower().split('/')[-1]
        cap = (48 * MIB if name == 'bundledassets.json' else 8 * MIB if name.endswith('.manifest')
               else 2 * MIB if name == 'info.plist' else 0)
        p = root / row['path']
        # Use only paths observed in the directory walk. Never traverse
        # a symlink, and refuse replacement between discovery and open.
        if p.resolve(strict=True) != p:
            raise ValueError('changed path')
        fd = os.open(p, os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0) | getattr(os, 'O_NONBLOCK', 0))
        with os.fdopen(fd, 'rb') as file:
            if not os.path.samestat(os.fstat(fd), original):
                raise ValueError('changed file')
            digest = hashlib.sha256()
            collected = bytearray()
            remaining = size
            while remaining:
                buf = file.read(min(remaining, MIB))
                if not buf:
                    raise ValueError('short read')
                if remaining == size:
                    kind = signature(buf[:32])
                    if kind:
                        row['signature'] = kind
                digest.update(buf)
                if size <= cap:
                    collected.extend(buf)
                remaining -= len(buf)
            row['sha256'] = digest.hexdigest()
            if cap and size > cap:
                self.omitted['metadata_budget'] += 1
            else:
                try:
                    self.decode(row, file, bytes(collected))
                except (ValueError, TypeError, KeyError, IndexError, OverflowError, RecursionError, ExpatError,
                        struct.error, zipfile.BadZipFile, plistlib.InvalidFileException):
                    self.omitted['opaque_metadata'] += 1
            after = os.fstat(fd)
            if (after.st_size, after.st_mtime_ns, after.st_ctime_ns) != (
                    original.st_size, original.st_mtime_ns, original.st_ctime_ns):
                raise ValueError('changed file')

    def walk(self, root, subdir, files):
        # Stop *listing* at the budget. An enormous directory cannot
        # allocate unlimited memory even if every entry is a link.
        if len(subdir.parts) >= 48:
            self.omitted['depth'] += 1
            return
        folder = root / subdir
        if folder.resolve(strict=True) != folder:
            raise ValueError('changed path')
        names = []
        with os.scandir(folder) as listing:
            for entry in listing:
                if self.entries >= self.max_files:
                    self.omitted['entry_budget'] += 1
                    break
                self.entries += 1
                names.append(entry.name)
        for name in sorted(names):
            p = subdir / name
            if not safe(p.as_posix()):
                self.omitted['excluded'] += 1
                continue
            try:
                item = (root / p).lstat()
                if stat.S_ISDIR(item.st_mode):
                    self.walk(root, p, files)
                elif stat.S_ISREG(item.st_mode):
                    files.append((p.as_posix(), item))
                else:
                    self.omitted['symlinks' if stat.S_ISLNK(item.st_mode) else 'special'] += 1
            except OSError:
                self.omitted['inaccessible'] += 1

    def collect(self, target):
        if target.is_symlink():
            raise ValueError('choose the real path')
        target = target.resolve(strict=True)
        files = []
        if target.is_file() and safe(target.name):
            root = target.parent
            self.entries = 1
            files.append((target.name, target.stat()))
        elif target.is_dir():
            root = target
            self.walk(root, Path(), files)
        else:
            raise ValueError('unavailable input')
        # Give declaration files first use of the read budget. Inventory
        # other files even if too little budget remains to hash them.
        def priority(pair):
            name = pair[0].lower().split('/')[-1]
            rank = (0 if name in ('info.plist', 'bundledassets.json') else
                    1 if name.endswith('.manifest') else 2)
            return rank, pair[0]
        inspection = []
        for name, item in sorted(files, key=priority):
            row = self.add('file', name, size=item.st_size)
            if row is None:
                break
            inspection.append((row, item))
        for row, item in inspection:
            try:
                self.inspect(root, row, item)
            except OSError:
                self.omitted['unreadable'] += 1
        counts = Counter(r['kind'] for r in self.rows)
        omitted = dict(sorted(self.omitted.items()))
        return dict(schema=1, policy=self.policy, rows=self.rows, omissions=omitted,
                    coverage=dict(entries=self.entries, files=counts['file'], bundles=counts['bundle'],
                                  indexes=counts['index'], assets=counts['asset'], members=counts['member'], dependencies=self.labels,
                                  bytes_hashed=sum(r['size'] for r in self.rows if 'sha256' in r),
                                  symlinks=self.omitted['symlinks'], source_complete=not omitted))


if __name__ == '__main__':
    try:
        scanner = Scan(int(sys.argv[2]), int(sys.argv[3]), *sys.argv[4:])
        print(json.dumps(scanner.collect(Path(sys.argv[1])), ensure_ascii=False,
                         allow_nan=False, separators=(',', ':')))
    except Exception as exc:
        # A library exception can quote an untrusted file name or file data.
        print('Unable to inventory a stable, regular local target (' + type(exc).__name__ + ').', file=sys.stderr)
        sys.exit(2)
