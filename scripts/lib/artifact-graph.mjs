export function project({ dependencies, ...row }) {
  return dependencies ? { ...row, dependency_count: dependencies.length } : row;
}

function scope(rows, row) {
  const owner = row.owner ? rows[row.owner - 1].path : row.path;
  const parts = owner.split('/');
  parts.pop();
  const pos = parts.lastIndexOf('bundledassets');
  if (pos >= 0 && !row.owner) parts.length = pos;
  return parts.length ? parts.join('/') + '/' : '';
}

const declaration = (r) => r.kind === 'bundle' || r.kind === 'index';
// A catalog's directory and its logical resource name are independent.
// /one + two/light must not resolve against /one/two + light.
const keyOf = (prefix, label) => prefix + '\0' + label;

// Track build indexes separately from runtime catalogs. A dependency can
// resolve in both reports without making either report ambiguous.
function declarations(rows) {
  const maps = { bundle: new Map(), index: new Map(), builds: new Map() };
  function add(map, key, row) {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(row);
  }
  for (const r of rows) {
    if (!declaration(r)) continue;
    const k = keyOf(scope(rows, r), r.path);
    add(maps[r.kind], k, r);
    // Two independent builds can occupy one directory. A direct edge
    // must stay inside the build that declared its source.
    if (r.kind === 'index') {
      if (!maps.builds.has(r.owner)) maps.builds.set(r.owner, new Map());
      add(maps.builds.get(r.owner), r.path, r);
    }
  }
  return maps;
}

export function neighbors(rows, node) {
  const maps = declarations(rows);
  const related = [];
  const resolution = { resolved: 0, ambiguous: 0, unresolved: 0 };
  function add(role, other, matches = 1, label, occurrences) {
    related.push({ role, matches, occurrences, ...(other ? project(other) : { row: null, path: label }) });
  }
  if (node.owner) add('declared-by', rows[node.owner - 1]);
  const deps = new Map();
  for (const dep of node.dependencies || []) deps.set(dep, (deps.get(dep) || 0) + 1);
  const prefix = scope(rows, node);
  for (const [label, n] of deps) {
    const k = keyOf(prefix, label);
    const indexed = node.kind === 'index' ? maps.builds.get(node.owner).get(label) : maps.index.get(k);
    const groups = [maps.bundle.get(k), indexed].filter(Boolean);
    if (!groups.length) {
      resolution.unresolved++;
      add('depends', null, 0, label, n);
    } else {
      resolution[groups.some((hits) => hits.length > 1) ? 'ambiguous' : 'resolved']++;
      for (const hits of groups) for (const item of hits) add('depends', item, hits.length, label, n);
    }
  }
  const key = keyOf(prefix, node.path);
  const physical = prefix + node.path;
  for (const r of rows) {
    if (r.owner === node.row) add('declares', r);
    if (node.kind === 'file' && declaration(r)) {
      const root = scope(rows, r);
      if (node.path === root + r.path || node.path === root + r.path + '.manifest')
        add(r.kind, r, maps[r.kind].get(keyOf(root, r.path)).length);
    }
    if (declaration(node)) {
      const n = maps[node.kind].get(key).length;
      if (r.kind === 'file' && r.path === physical) add('file', r, n);
      if (r.kind === 'file' && r.path === physical + '.manifest') add('manifest', r, n);
      if (r.dependencies?.length && scope(rows, r) === prefix) {
        if (node.kind === 'index' && r.kind === 'index' && node.owner !== r.owner) continue;
        const hits = r.dependencies.filter((d) => d === node.path).length;
        if (hits) add('required-by', r, n, undefined, hits);
      }
    }
  }
  if (declaration(node)) {
    const kind = node.kind === 'index' ? 'bundle' : 'index';
    const hits = maps[kind].get(key);
    if (hits) for (const r of hits) add(kind, r, hits.length);
  }
  return { related, resolution };
}

// Compare sets only. Raw occurrence counts and all original ordinals remain
// available through refs and view. No query reopens the distribution.
function agreement(left, right) {
  if (!left || !right) return 'unknown';
  return left.size === right.size && [...left].every((k) => right.has(k)) ? 'match' : 'different';
}

const labels = (r) => (r?.dependencies && !r.incomplete_dependencies ? new Set(r.dependencies) : null);

export function audit(rows, issuesOnly) {
  const maps = declarations(rows);
  const files = new Map(rows.filter((r) => r.kind === 'file').map((r) => [r.path, r]));
  const keys = new Set([...maps.bundle.keys(), ...maps.index.keys()]);
  const counts = { names: keys.size, size: {}, sidecar: {}, direct: {}, reachable: {} };
  const items = [];
  // A cyclic graph cannot loop forever. Cap total edge visits too, since
  // a dense graph can otherwise demand quadratic traversal of a small file.
  let visits = 2000000;
  function reach(root, build, all) {
    if (!all) return { reachable: 'unknown' };
    const seen = new Set([root]);
    for (const node of seen) {
      const links = build.get(node);
      if (!links?.length) return { reachable: 'unresolved' };
      if (links.length > 1) return { reachable: 'ambiguous' };
      if (!links[0].dependencies || links[0].incomplete_dependencies) return { reachable: 'unknown' };
      for (const next of links[0].dependencies) {
        if (--visits < 0) return { reachable: 'budget' };
        seen.add(next);
      }
    }
    seen.delete(root);
    return { reachable: agreement(all, seen), reachable_count: seen.size };
  }
  const single = (list) => (list?.length === 1 ? list[0] : null);
  for (const key of keys) {
    const path = key.replace('\0', '');
    const entries = maps.index.get(key),
      catalogs = maps.bundle.get(key);
    const index = single(entries),
      bundle = single(catalogs);
    const manifest = files.get(path + '.manifest'),
      file = files.get(path);
    const direct = labels(index),
      all = labels(bundle);
    const ambiguous = entries?.length > 1 || catalogs?.length > 1;
    const item = {
      path,
      bundle: bundle?.row,
      index: index?.row,
      manifest: manifest?.row,
      file: file?.row,
      direct_count: direct?.size,
      catalog_count: all?.size,
      size:
        catalogs?.length > 1
          ? 'ambiguous'
          : file && bundle?.size !== undefined
            ? file.size === bundle.size
              ? 'match'
              : 'different'
            : 'unknown',
      sidecar: entries?.length > 1 ? 'ambiguous' : agreement(direct, labels(manifest)),
      direct: ambiguous ? 'ambiguous' : agreement(direct, all),
      ...(ambiguous
        ? { reachable: 'ambiguous' }
        : index
          ? reach(index.path, maps.builds.get(index.owner), all)
          : { reachable: 'unknown' }),
    };
    for (const key of ['size', 'sidecar', 'direct', 'reachable']) {
      const status = item[key];
      counts[key][status] = (counts[key][status] || 0) + 1;
    }
    // A catalog can include transitive references. That alone is ordinary
    // when the actual reachable set and the build's direct sidecar agree.
    if (!issuesOnly || [item.size, item.sidecar, item.reachable].some((x) => x !== 'match')) items.push(item);
  }
  return { counts, items };
}

// An asset names a line in a sidecar. Follow its declaring file, never a
// substring of its name or a path supplied by the declaration. The catalog
// can identify an endpoint but AllDependencies is not a direct edge.
function endpoint(rows, subject) {
  if (subject.kind === 'index') return [subject];
  const file = subject.kind === 'asset' ? rows[subject.owner - 1] : subject;
  if (file.kind !== 'file' && file.kind !== 'bundle') return [];
  const prefix = scope(rows, file);
  return rows.filter((r) => {
    if (r.kind !== 'index') return false;
    const root = scope(rows, r);
    if (file.kind === 'bundle') return root === prefix && file.path === r.path;
    const name = root + r.path;
    return file.path === name + '.manifest' || (subject.kind === 'file' && file.path === name);
  });
}

// Walk one build at a time. The order of the direct list breaks ties
// between equally short witnesses. A cycle can make a large group of
// apparently unrelated resources show up in each other's catalogs.
export function bundlePath(rows, from, to) {
  const route = { from: from.row, to: to.row };
  const stop = (status) => ({ route: { ...route, status }, items: [] });
  const a = endpoint(rows, from),
    b = endpoint(rows, to);
  if (a.length > 1 || b.length > 1) return stop('ambiguous');
  if (!a.length || !b.length) return stop('unresolved');
  const [start] = a,
    [goal] = b;
  if (start.owner !== goal.owner) return stop('different-index');
  route.build = start.owner;
  const names = declarations(rows).builds.get(start.owner);
  const files = new Map(rows.filter((r) => r.kind === 'file').map((r) => [r.path, r]));
  if (names.get(start.path).length > 1 || names.get(goal.path).length > 1) return stop('ambiguous');
  const prior = new Map([[start, null]]);
  const reverse = new Map();
  let ambiguous = 0,
    unresolved = 0,
    incomplete = 0;
  // A Map iterator visits appended keys in insertion order. No recursion,
  // no queue shifts and at most one read of each retained outgoing list.
  for (const r of prior.keys()) {
    if (!r.dependencies || r.incomplete_dependencies) incomplete++;
    for (const label of new Set(r.dependencies)) {
      const matches = names.get(label);
      if (!matches) unresolved++;
      else if (matches.length > 1) ambiguous++;
      else {
        const [next] = matches;
        if (!prior.has(next)) prior.set(next, r);
        if (!reverse.has(next)) reverse.set(next, []);
        reverse.get(next).push(r);
      }
    }
  }
  const mutual = new Set([start]);
  for (const r of mutual) for (const prev of reverse.get(r) || []) mutual.add(prev);
  Object.assign(route, {
    unresolved,
    ambiguous,
    incomplete,
    reachable: prior.size - 1,
    mutual: reverse.has(start) ? mutual.size : 0,
    returns: reverse.has(start) && mutual.has(goal),
  });
  if (!prior.has(goal)) return stop(unresolved || ambiguous || incomplete ? 'incomplete' : 'no-retained-path');
  const path = [];
  for (let r = goal; r; r = prior.get(r)) path.push(r);
  route.hops = path.length - 1;
  route.status = route.hops === 0 ? 'same-bundle' : route.hops === 1 ? 'direct' : 'indirect';
  const prefix = scope(rows, start);
  const items = path.reverse().map((r, hop) => {
    const file = files.get(prefix + r.path);
    const side = files.get(prefix + r.path + '.manifest');
    return { hop, ...project(r), file: file?.row, manifest: side?.row, sidecar: agreement(labels(r), labels(side)) };
  });
  return { route, items };
}
