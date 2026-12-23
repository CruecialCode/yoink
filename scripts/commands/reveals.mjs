import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from '../lib/args.mjs';
import { YoinkError } from '../lib/errors.mjs';
import { emit } from '../lib/out.mjs';
import { findRun } from '../lib/run.mjs';

export const usage = `Y reveals script | scan rest.json [hover.json focus.json ...] [--run D] [--names] [--json]
Print a passive control inventory script, or compare its private snapshots in input order.
Keep snapshots inside the run. The output queues observations for human review.
No navigation or interaction is performed. See references/coverage.md.`;

// This function is also printed as a standalone expression. Read rendered metadata
// only. Do not inspect inputs, attribute bags, storage, requests or framework state.
export function observeControls() {
  const round = n => Math.round(n * 100) / 100;
  const controls = [];
  const selectors = 'button,a[href],input:not([type=hidden]),select,textarea,summary,[tabindex],[role],[aria-haspopup],[aria-expanded]';
  const roles = /^(?:button|switch|checkbox|combobox|link|menuitem(?:radio|checkbox)?|option|radio|searchbox|slider|spinbutton|tab|textbox|treeitem)$/;
  const inspect = root => {
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) inspect(el.shadowRoot);
      if (!el.matches(selectors)) continue;
      const role = el.getAttribute('role') || (el.localName === 'a' ? 'link' : el.localName);
      if (!roles.test(role) && !el.matches('button,input,select,textarea,summary,[tabindex],[aria-haspopup],[aria-expanded]')) continue;
      const rect = el.getBoundingClientRect();
      const why = new Set();
      if (rect.width < 1 || rect.height < 1) why.add('no-box');
      if (rect.bottom <= 0 || rect.right <= 0 || rect.left >= innerWidth || rect.top >= innerHeight) why.add('outside');
      if (['hidden','collapse'].includes(getComputedStyle(el).visibility)) why.add('visibility');
      let opacity = 1;
      for (let node = el; node; node = node.parentElement || node.getRootNode()?.host) {
        const css = getComputedStyle(node);
        opacity *= Number(css.opacity);
        if (css.display === 'none' || css.contentVisibility === 'hidden') why.add('display');
        if (node.inert || node.getAttribute('aria-hidden') === 'true') why.add('semantics');
        if (node === el || (css.overflowX === 'visible' && css.overflowY === 'visible')) continue;
        const b = node.getBoundingClientRect();
        if ((css.overflowX !== 'visible' && (rect.right <= b.left || rect.left >= b.right)) ||
            (css.overflowY !== 'visible' && (rect.bottom <= b.top || rect.top >= b.bottom))) why.add('clipped');
      }
      if (opacity < .03) why.add('opacity');
      const title = el.getAttribute('aria-label') || el.getAttribute('title');
      const text = el.matches('button,a,summary,[role^=menuitem],[role=option],[role=tab]') &&
        !el.isContentEditable && !el.querySelector('input,select,textarea,[contenteditable]') ? el.innerText : '';
      controls.push({ role, name: (title || text || '').replace(/\s+/g, ' ').trim().slice(0,120),
        rect: [rect.left,rect.top,rect.width,rect.height].map(round), why: [...why],
        hover: el.matches(':hover'), focus: el.matches(':focus-within'),
        disabled: el.matches(':disabled,[aria-disabled=true]'), expanded: el.getAttribute('aria-expanded'),
        popup: el.getAttribute('aria-haspopup') });
    }
  };
  inspect(document);
  return { version: 1, size: [innerWidth,innerHeight], controls };
}

const dim = n => Number.isSafeInteger(n) && n > 0;
const valid = v => typeof v === 'string' && v.length <= 150;
export function differences(views, names = false) {
  if (!views.length) throw new YoinkError('Supply a resting snapshot.', 2);
  const keys = new Map();
  for (const [i, view] of views.entries()) {
    if (view?.version !== 1 || !Array.isArray(view.size) || view.size.length !== 2 || !view.size.every(dim) ||
        !Array.isArray(view.controls)) throw new YoinkError('Invalid inventory at step ' + i, 2);
    if (view.size.some((v,j) => v !== views[0].size[j])) throw new YoinkError('Compare one viewport per scan.', 2);
    const seen = new Map();
    for (const [n, c] of view.controls.entries()) {
      if (!valid(c?.role) || !valid(c.name) || !Array.isArray(c.why) || !c.why.every(valid) ||
          !Array.isArray(c.rect) || c.rect.length !== 4 || !c.rect.every(Number.isFinite) ||
          [c.hover,c.focus,c.disabled].some(b => typeof b !== 'boolean') ||
          ![null,'true','false'].includes(c.expanded) || !(c.popup === null || valid(c.popup)))
        throw new YoinkError('Invalid control at step ' + i + ', index ' + n, 2);
      const base = JSON.stringify([c.role, c.name]);
      const index = seen.get(base) || 0;
      seen.set(base, index + 1);
      const key = base + index;
      if (!keys.has(key)) keys.set(key, { role: c.role, ...(names ? { name: c.name } : {}), index,
        samples: Array(views.length).fill(null) });
      keys.get(key).samples[i] = { n, rect: c.rect, why: c.why, focus: c.focus, hover: c.hover,
        expanded: c.expanded, popup: c.popup, disabled: c.disabled };
    }
    for (const [base, count] of seen) {
      if (count > 1 || !JSON.parse(base)[1]) for (let j=0; j<count; j++) keys.get(base+j).ambiguous = true;
    }
  }
  const queue = [];
  for (const entry of keys.values()) {
    const s = entry.samples, rest = s[0];
    const flags = [];
    if (!rest) flags.push('appears');
    if (rest?.why.length) flags.push('concealed');
    if (rest && s.includes(null)) flags.push('disappears');
    if (rest?.why.length && s.some(x => x && !x.why.length)) flags.push('revealed');
    if (s.some(x => x && (x.expanded !== null || x.popup && x.popup !== 'false'))) flags.push('disclosure');
    if (rest && s.some(x => x && x.disabled !== rest.disabled)) flags.push('availability');
    if (flags.length) queue.push({ ...entry, flags });
  }
  return { size: views[0].size, steps: views.length, counts: { distinct: keys.size, review: queue.length,
    revealed: queue.filter(e => e.flags.includes('revealed')).length }, queue };
}

export default function run(ctx) {
  const { flags, positionals: [action, ...files] } = parseArgs(ctx.argv, { flags: {
    run: 'string', names: 'boolean', json: 'boolean' } });
  if (action === 'script' && !files.length) {
    const expression = '(' + observeControls.toString() + ')()';
    emit(ctx, [expression], { expression });
    return 0;
  }
  if (action !== 'scan' || !files.length) throw new YoinkError(usage, 2);
  const root = fs.realpathSync(findRun(flags.run, ctx.cwd));
  const data = differences(files.map(name => {
    try {
      if (path.isAbsolute(name) || name.split(/[\\/]/).includes('..')) throw Error();
      const file = fs.realpathSync(path.join(root, name));
      if (!file.startsWith(root + path.sep) || !fs.statSync(file).isFile()) throw Error();
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch { throw new YoinkError('Missing, unsafe or invalid control inventory.', 2); }
  }), flags.names);
  emit(ctx, [data.counts.review + ' controls to check across ' + data.steps + ' snapshots',
    ...data.queue.map(x => [x.role, x.name, x.samples.map(c => c?.n ?? '-').join('/'),
      x.flags.join(', '), x.ambiguous ? '(check identity)' : ''].filter(Boolean).join(' '))], data);
  return 0;
}
