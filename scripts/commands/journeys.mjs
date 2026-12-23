import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { parseArgs } from '../lib/args.mjs';
import { YoinkError } from '../lib/errors.mjs';
import { emit } from '../lib/out.mjs';
import { findRun } from '../lib/run.mjs';
import { pngSize } from '../lib/png.mjs';

export const usage = `Y journeys scan|check [--stage 7|8] [--run D] [--json]
Find shared journeys and potential changes of role in the parity ledger. Check synchronized and next-visit traces and
matched-viewport density evidence in recon/journeys.json. See references/coverage.md.`;

const shared = /\b(?:multi[ -]?(?:player|user)|co[ -]?(?:author|edit)\w*|collaborat\w*|concurrent\w*|simultaneous\w*|shared (?:cursor|board|room|editing)|live (?:session|room|classroom|poll|quiz|presentation)|breakout\w*|presence|real[ -]?time|follow (?:the )?(?:host|presenter)|synchroni[sz]\w*)\b/i;
const instant = /\b(?:multi[ -]?player|co[ -]?edit\w*|synchronous|simultaneous\w*|real[ -]?time|shared (?:cursor|board|room|editing)|presence|without (?:a )?re(?:load|fresh)|live (?:poll|room|quiz|presentation)|breakout\w*)\b/i;
const tag = x => typeof x === 'string' && /^[a-z][a-z0-9_-]{0,63}$/i.test(x);
const concrete = x => typeof x === 'string' && x.trim().length >= 14;
const stages = [
  ['before','actor'], ['watch','observer'], ['change','actor'], ['receive','observer'],
  ['reconnect','observer'], ['deny','outsider'], ['revoke','actor'], ['denied','observer']
];
const limits = { text: 1, chrome: 4, pitch: 3, rows: 0 };
const stateKeys = ['role', 'route', 'mode', 'focus'];
const buildId = x => ['development','packaged','installed'].includes(x?.channel) && /^[a-f0-9]{64}$/.test(x?.binary || '');
function box(r, view) {
  return Array.isArray(r) && r.length === 4 && r.every(Number.isFinite) &&
    r[0] >= 0 && r[1] >= 0 && r[2] > r[0] && r[3] > r[1] && r[2] <= view.width && r[3] <= view.height;
}
function matches(view, record, label, issues) {
  if (record.origin !== 'viewport') issues.push(label + ' requires an original viewport, not a crop or perspective reconstruction');
  if (stateKeys.some(k => !tag(view.state?.[k]) || record.state?.[k] !== view.state[k]) ||
      !Number.isFinite(view.state?.zoom) || view.state.zoom <= 0 || record.state?.zoom !== view.state.zoom)
    issues.push(label + ' mismatch in role, route, mode, focus or zoom');
  const { ink, clip, overlays, landmark } = record;
  if (!box(landmark, view) || !box(ink, view) || !box(clip, view) || !Array.isArray(overlays) ||
      overlays.some(r => !box(r, view))) {
    issues.push(label + ' give logical bounds for landmark, ink, clip and overlays');
    return;
  }
  if (ink[0] < clip[0] || ink[1] < clip[1] || ink[2] > clip[2] || ink[3] > clip[3])
    issues.push(label + ' glyphs exceed the clipping region');
  if (overlays.some(r => r[0] < ink[2] && ink[0] < r[2] && r[1] < ink[3] && ink[1] < r[3]))
    issues.push(label + ' overlay obscures the protected line');
  return landmark;
}

function file(root, name) {
  if (!name || typeof name !== 'string' || path.isAbsolute(name) || name.split(/[\\/]/).includes('..')) throw Error('invalid relative file');
  const p = fs.realpathSync(path.join(root, name));
  if (!p.startsWith(root + path.sep) || !fs.statSync(p).isFile()) throw Error('unsafe evidence file');
  return fs.readFileSync(p);
}

function fields(r) {
  return [r.title, r.notes, r.check?.ref, r.screen, r.source?.note,
    ...(r.source?.evidence || []).map(x => x.note)].filter(Boolean);
}

// Advisory cues, independent of synchronized delivery. Work within one
// field and line so a screen named "editor" cannot finish a sentence.
const elevated = '(?:editor|admin(?:istrator)?|owner|viewer|moderator|author|teacher|instructor|reviewer|facilitator|host|operator|collaborator|commenter|organi[sz]er|manager)s?';
const persona = '(?:' + elevated + '|(?:person|member|guest|reader|learner|student|user|visitor|participant|player)s?)';
const article = '(?:(?:an?|the|another|last|current|their|your|my|our|new|this) ){0,2}';
const change = '(?:(?:reassign|assign|grant|adjust|gain)(?:s|ed|ing)?|withdraw(?:s|ing|n)?|withdrew|los(?:es?|ing|t)|switch(?:es|ed|ing)?|(?:chang|revok|remov|updat)(?:e[ds]?|ing))';
const right = '(?:roles?|permissions?|privileges?|rights|authority|access(?: level)?)';
const subject = "(?:(?:to|from|as|between) )?" + article + "(?:(?:" + persona + "|account|workspace|team|course|group)(?:'s?)? )?";
const modifier = '(?:(?:edit|editing|editorial|read|write|admin|navigation|extra|purchased|group|full|temporary|shared|private|public|project|team) )?';
const chrome = "(?!'| (?:filter|badge|column|icon|check|button|label|panel|profile|toolbar|setting|list|block|zoom|mode|page|menu|dropdown|picker|selector|tab|view|screen|window|tag|chip|avatar|dialog|modal|card)s?\\b)";
const cue = pattern => new RegExp('\\b' + pattern + '\\b' + chrome, 'i');
const transitions = [
  cue(change + ' ' + subject + '(?:' + modifier + '|' + elevated + ' )' + right),
  cue('grant(?:s|ed|ing)? (?:admin|moderator|owner|editor)(?=$| to )'),
  // A status change or passive statement, as distinct from a list of access grants.
  cue(right + ' (?:(?:is|are|was|were|gets?|(?:has|have|will|can|may) be(?:en)?) )?' +
    '(?:changed?|changing|revok(?:ed|ing)|revocation|remov(?:al|ed)|(?:re)?assign(?:ment|ed)|granted|updated|lost|withdrawn)'),
  cue('(?:(?:promot|demot|upgrad|downgrad|becom)(?:e[ds]?|ing)|became) (?:(?:to|from) )?' + article + persona),
  cue('(?:makes?|made|making) ' + article + persona + ' ' + article + elevated),
  cue('(?:switch(?:es|ed|ing)?|remov(?:e[ds]?|ing)) (?:from|to) (?!the (?:editor|viewer)\\b)' + article + persona),
  cue('switch(?:es|ed|ing)? from the (?:editor|viewer) to ' + article + persona),
  cue('(?:(?:preview|view|test|act|enroll|join)(?:s|ed|ing)?|(?:brows|invit)(?:e[ds]?|ing)) as ' + article + persona),
  cue('preview(?:s|ed|ing)? (?:in )?' + article + persona + ' view'),
  cue('(?:invit(?:e[ds]?|ing)|enroll(?:s|ed|ing)?|shar(?:e[ds]?|ing) with) ' + article +
    '(?:' + persona + '|group)(?: or group)? as ' + article + persona),
  /\bimpersonat(?:e[ds]?|ing|ion)\b/i,
  /\b(?:transfer(?:s|red|ring)? (?:(?:of|the|workspace|account|team|project) ){0,2}ownership|ownership transfer(?:s|red|ring)?)\b/i,
];

export function roleChangeCandidates(rows) {
  return rows.filter(r => fields(r).some(field => String(field).split(/[\r\n.!?]+/).some(part => {
    const text = part.trim().replace(/[ \t]+/g, ' ').replaceAll('’', "'")
      .replace(/\b(?:camera|microphone|notifications?|location|device|clipboard|audio) (?:permissions?|access)\b/gi, '|')
      .replace(/\b(?:permissions?|access) (?:to |for )?(?:use |send |access )?(?:the )?(?:camera|microphone|notifications?|location|device|clipboard|audio)\b/gi, '|');
    return transitions.some(pattern => pattern.test(text));
  }))).map(r => r.id);
}

export function journeyCandidates(rows) {
  return rows.filter(r => /^(live|collaborate|multiplayer|presence|coediting)$/i.test(r.screen) ||
    shared.test(fields(r).join(' '))).map(r => r.id);
}

export function journeys(dir, stage = 7, scan = false) {
  const root = fs.realpathSync(dir);
  const read = name => JSON.parse(file(root, name));
  const { rows } = read('parity-ledger.json');
  const known = new Map(rows.map(row => [row.id, row]));
  const candidates = journeyCandidates(rows);
  if (scan) {
    const roleChanges = roleChangeCandidates(rows);
    return { candidates, roleChanges, counts: { candidates: candidates.length, roleChanges: roleChanges.length }, issues: [] };
  }
  const { shared: plans, density, target } = read('recon/journeys.json');
  const issues = [], handled = new Set(), seen = new Set();
  const counts = { candidates: candidates.length, planned: 0, blocked: 0, excluded: 0, traces: 0, views: 0 };
  function pin(item, label) {
    try {
      const bytes = file(root, item.file);
      if (bytes.length && createHash('sha256').update(bytes).digest('hex') === item.sha256) return bytes;
    } catch {}
    issues.push(label + ' missing, unsafe, empty or stale evidence');
  }
  function frame(item, label, distinct) {
    const bytes = pin(item, label);
    if (!bytes) return;
    if (distinct.has(item.sha256)) issues.push(label + ' reuses a frame');
    distinct.add(item.sha256);
    try { return pngSize(bytes); } catch { issues.push(label + ' requires a PNG'); }
  }
  function replay(p, label) {
    const errors = issues.length;
    const data = pin(p.trace, label + ' trace');
    if (!data) return;
    let events;
    try { events = JSON.parse(data).events; } catch {}
    const delayed = p.delivery === 'next-visit';
    const steps = delayed ? [...stages.slice(0,3), ['visit','observer'], ...stages.slice(3)] : stages;
    if (!Array.isArray(events) || events.length !== steps.length) return issues.push(label + ' missing ordered events');
    const clients = new Map(), actors = new Set(), sessions = new Set(), distinct = new Set();
    let last = -1;
    steps.forEach(([kind, role], i) => {
      const e = events[i], step = label + ' ' + kind;
      if (!e || e.kind !== kind || e.role !== role || !Number.isSafeInteger(e.ms) || e.ms <= last ||
          !tag(e.object) || e.object !== events[0]?.object || !tag(e.account) || !tag(e.session) || !concrete(e.result)) {
        issues.push(step + ' missing role, account, session, common object, ordered time or outcome');
        return;
      }
      last = e.ms;
      if (!clients.has(role)) {
        if (actors.has(e.account) || sessions.has(e.session)) issues.push(step + ' needs an independent account and session');
        clients.set(role, e);
        actors.add(e.account);
        sessions.add(e.session);
      }
      const client = clients.get(role);
      if (client.account !== e.account || client.session !== e.session) issues.push(step + ' changed identity');
      if (['change','visit','receive','reconnect'].includes(kind) && (!tag(e.change) || e.change !== events[2]?.change))
        issues.push(step + ' must follow the same change');
      if (delayed && ['visit','receive','reconnect'].includes(kind) && e.route !== p.route)
        issues.push(step + ' must use the planned destination');
      if (delayed && kind === 'visit' && !concrete(e.input)) issues.push(step + ' needs the navigation input');
      if (kind === 'receive' && e.reloaded !== false)
        issues.push(step + ' must happen without reload' + (delayed ? ' after the explicit visit' : ''));
      if (['deny','denied'].includes(kind) && e.access !== false) issues.push(step + ' must verify refusal');
      frame(e, step, distinct);
    });
    if (issues.length === errors) counts.traces++;
  }
  if (!Array.isArray(plans) || !Array.isArray(density) || (!plans.length && !density.length))
    throw new YoinkError('journeys needs shared and density lists with at least one entry', 2);
  for (const [i, p] of plans.entries()) {
    const label = 'shared[' + i + ']';
    if (!Array.isArray(p.rows) || !p.rows.length) { issues.push(label + ' missing ledger rows'); continue; }
    for (const row of p.rows) {
      if (!known.has(row) || handled.has(row)) issues.push(label + ' unknown or duplicate ledger row');
      handled.add(row);
      if (p.blocked && known.get(row)?.status === 'verified') issues.push(label + ' blocked source marked verified');
    }
    if (p.exclude) {
      if (!concrete(p.exclude) || p.blocked || p.trace) issues.push(label + ' explain a false match separately');
      counts.excluded++;
      continue;
    }
    const evidence = pin(p.source, label + ' source');
    if (p.delivery !== undefined && !['synchronous','next-visit'].includes(p.delivery))
      issues.push(label + ' unknown delivery contract');
    if (p.delivery === 'next-visit') {
      if (!tag(p.route) || !concrete(p.visitEvidence) || !evidence?.toString('utf8').includes(p.visitEvidence))
        issues.push(label + ' specify a next-visit route and exact passage from the pinned source');
      if (instant.test([p.expect, p.action, p.visitEvidence, ...p.rows.map(id => known.get(id)?.title)].join(' ')))
        issues.push(label + ' a synchronous outcome needs a separate live trace');
    }
    if (!['action','anchor','expect','recovery','denial'].every(k => concrete(p[k])) ||
        !concrete(p.actor) || !concrete(p.observer) || p.actor.trim() === p.observer.trim())
      issues.push(label + ' specify both roles, anchor, change, expected result, recovery and denial');
    if (p.blocked) {
      counts.blocked++;
      if (!concrete(p.blocked) || !concrete(p.substitute)) issues.push(label + ' document source barrier and substitute');
    }
    counts.planned++;
    if (stage === 8) replay(p, label);
  }
  for (const id of candidates) if (!handled.has(id)) issues.push('unreviewed shared outcome ' + id);
  if (stage === 8 && density.length && !buildId(target)) issues.push('specify target channel and binary digest for this review');
  for (const [i, view] of density.entries()) {
    const label = 'density[' + i + ']';
    if (!known.has(view.row) || !concrete(view.anchor)) issues.push(label + ' needs ledger row and matching landmark');
    if (![view.width, view.height].every(x => Number.isSafeInteger(x) && x > 0)) issues.push(label + ' missing logical viewport');
    let sourceBox;
    for (const side of stage === 8 ? ['source', 'candidate'] : ['source']) {
      const v = view[side];
      const size = frame(v, label + ' ' + side, seen);
      if (!size) continue;
      if (!Number.isFinite(v.dpr) || v.dpr < 0.5 || v.dpr > 5 ||
          Math.round(view.width * v.dpr) !== size.width || Math.round(view.height * v.dpr) !== size.height)
        issues.push(label + ' ' + side + ' viewport and DPR do not match original pixels');
      const measurement = pin(v.measure, label + ' ' + side + ' measurement');
      let record;
      try { record = JSON.parse(measurement); } catch {}
      if (record) {
        const rect = matches(view, record, label + ' ' + side, issues);
        if (side === 'source') sourceBox = rect;
        else {
          if (rect && sourceBox && rect.some((edge, i) => Math.abs(edge - sourceBox[i]) > 4))
            issues.push(label + ' landmark moved by more than 4 points');
          const receipt = pin(record.launch, label + ' launch receipt');
          let launch;
          try { launch = JSON.parse(receipt); } catch {}
          if (!buildId(launch) || launch.channel !== target?.channel || launch.binary !== target?.binary ||
              !Array.isArray(launch.frames) || !launch.frames.includes(v.sha256))
            issues.push(label + ' frame cannot establish this build or launch channel');
        }
      }
      if (!record || record.frame !== v.sha256 || record.dpr !== v.dpr || !concrete(record.method) ||
          Object.keys(limits).some(k => record[k] !== v[k]) ||
          !Array.isArray(record.tops) || record.tops.length !== v.rows ||
          record.tops.some((y, i) => !Number.isFinite(y) || y < 0 || y >= view.height ||
            (i > 0 && Math.abs(y - record.tops[i - 1] - v.pitch) > 1)))
        issues.push(label + ' ' + side + ' bind the measurement and full row positions to this frame');
      for (const [key, limit] of Object.entries(limits)) {
        if (!Number.isFinite(v[key]) || v[key] <= 0 || (key === 'rows' && !Number.isInteger(v[key])))
          issues.push(label + ' invalid ' + side + ' ' + key);
        else if (side === 'candidate' && Math.abs(v[key] - view.source?.[key]) > limit)
          issues.push(label + ' ' + key + ' differs by more than ' + limit);
      }
    }
    counts.views++;
  }
  return { ok: !issues.length, issues, counts };
}

export default function run(ctx) {
  const { flags, positionals } = parseArgs(ctx.argv, { flags: { run: 'string', json: 'boolean', stage: 'number' } });
  const [action] = positionals;
  const stage = flags.stage ?? 7;
  if (positionals.length !== 1 || !['scan','check'].includes(action) || ![7,8].includes(stage)) throw new YoinkError(usage, 2);
  const data = journeys(findRun(flags.run, ctx.cwd), stage, action === 'scan');
  const summary = Object.entries(data.counts).filter(([k]) => k !== 'roleChanges').map(([k, n]) => n + ' ' + k).join(', ');
  const lines = [summary, ...(data.candidates || data.issues.slice(0, 15))];
  if (data.issues.length > 15) lines.push('See --json for all gaps.');
  if (data.roleChanges?.length) {
    lines.push('', 'Possible changes of role (' + data.roleChanges.length + ')');
    lines.push(...data.roleChanges.slice(0, 12));
    if (data.roleChanges.length > 12) lines.push('See --json for all leads.');
  }
  emit(ctx, lines, data);
  return data.issues.length ? 1 : 0;
}
