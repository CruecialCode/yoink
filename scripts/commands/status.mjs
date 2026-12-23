import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from '../lib/args.mjs';
import { readJson } from '../lib/fsx.mjs';
import { findRun, readTarget, rel } from '../lib/run.mjs';
import { emit } from '../lib/out.mjs';
import { STAGES, reportPath } from '../lib/stages.mjs';
import { essentialGap, verifiedLedger, scoreLedger } from './ledger.mjs';
import { checkRun, outputsPresent, reportStamp } from './check.mjs';
import { discovery, location } from './help-map.mjs';

export const usage = `Y status [--run D] [--json] [--browser]
One line per stage: started or not, required outputs present, the gate's verdict, and the Yoink
version that wrote its report; then the next stage to work on, the ledger score and the rubric.
Warns when stage reports of one run were written by different Yoink versions. The canvas is not
loaded in a browser unless --browser is given: Y check does that.`;

function ledgerSummary(runDir) {
  try {
    const ledger = verifiedLedger(runDir);
    if (!ledger.rows.length) return { text: 'ledger: no rows yet', score: null };
    const s = scoreLedger(ledger);
    const gap = essentialGap(ledger.rows);
    const detail = `${s.matched}/${s.rows} matched, ${s.protected.matched}/${s.protected.rows} protected matched`;
    return { text: `ledger: ${gap ? gap + '. ' : ''}${detail}`, score: s, gap };
  } catch (err) {
    return { text: `ledger: unreadable (${err.message})`, score: null };
  }
}

function rubricLines(runDir, checked) {
  const out = [];
  for (const [mode, file] of [['parity', 'rubric/scores.json'], ['spec', 'rubric/spec-scores.json']]) {
    const s = readJson(path.join(runDir, file), null);
    if (!s || !Array.isArray(s.dimensions)) continue;
    if (!checked && s.pass) {
      out.push(`rubric (${mode}): saved result unverified. See Y check.`);
      continue;
    }
    const judged = s.dimensions.filter((d) => Number.isFinite(d.judge?.score)).length;
    const passed = s.dimensions.filter((d) => d.pass).length;
    const low = s.dimensions.filter((d) => Number.isFinite(d.computed?.score) && d.computed.score < d.min).map((d) => `${d.id} ${d.computed.score}`);
    out.push(`rubric (${mode}): ${s.pass ? 'PASS' : 'FAIL'}, ${passed} of ${s.dimensions.length} dimensions pass, ${judged} judged${low.length ? `; computed below the bar: ${low.join(', ')}` : ''}`);
  }
  return out;
}

export async function runStatus(runDir, { browser = false } = {}) {
  const r = await checkRun(runDir, { browser, helpSummary: true });
  const failuresBy = new Map();
  for (const f of r.failures) failuresBy.set(f.stage, (failuresBy.get(f.stage) || 0) + 1);
  const stages = STAGES.map((s, i) => {
    const st = r.stages[i];
    const text = fs.existsSync(path.join(runDir, reportPath(s.id))) ? fs.readFileSync(path.join(runDir, reportPath(s.id)), 'utf8') : null;
    return {
      n: s.n, id: s.id, name: s.name, optional: Boolean(s.optional),
      started: st.started, outputs: outputsPresent(runDir, s), required: s.outputs.length,
      ok: st.ok, failures: failuresBy.get(s.id) || 0, in_run: st.in_run !== false,
      report: text !== null, yoink: text !== null ? reportStamp(text) : null,
    };
  });
  const next = stages.find((s) => s.in_run && !s.optional && (!s.started || s.ok === false)) || null;
  const stamps = [...new Set(stages.map((s) => s.yoink).filter(Boolean))];
  return { stages, next, stamps, secrets: failuresBy.get('secrets') || 0, check: r };
}

export default async function run(ctx) {
  const { flags } = parseArgs(ctx.argv, { flags: { run: 'string', json: 'boolean', browser: 'boolean' } });
  const runDir = findRun(flags.run, ctx.cwd);
  const st = await runStatus(runDir, { browser: Boolean(flags.browser) });
  const ledger = ledgerSummary(runDir);
  const rubric = rubricLines(runDir, st.check.ok);
  let name = path.basename(runDir);
  let target, help;
  try {
    target = readTarget(runDir);
    name = target.name || name;
  } catch {
    // a broken target.yaml is reported by the intake line
  }

  const nameW = Math.max(...STAGES.map((s) => s.name.length));
  const shown = rel(ctx.cwd, runDir) || '.';
  const L = [`${name}: ${shown.startsWith('../') ? runDir : shown}`, ledger.text];
  if (st.check.help) {
    if (st.check.help.error) help = st.check.help;
    else {
      const { stage, counts, open, first, issues } = st.check.help;
      help = { stage, counts, open, first: first?.kind ? location(first) : '', gaps: issues.length };
      const replay = stage === 8 ? ` · ${counts.executed}/${counts.actions} actions replayed` : '';
      const excluded = counts.excluded ? ` · ${counts.excluded} excluded` : '';
      L.push(`Help · ${counts.mapped}/${counts.articles} mapped${excluded}${replay} · ${open} open`);
      if (open || issues.length) L.push(`  ${help.first || issues[0]} · Y help-map next --stage ${stage}`);
    }
  } else if (!st.check.promoted) {
    help = discovery(runDir, target);
  }
  if (help?.error || help?.warning) L.push('Help · ' + (help.error || help.warning));
  L.push(`  #  ${'stage'.padEnd(nameW)}  outputs  gate             report`);
  for (const s of st.stages) {
    const gate = !s.in_run ? 'not in this run' : !s.started ? (s.optional ? 'optional' : 'not started') : s.ok ? 'ok' : `FAIL (${s.failures})`;
    const outputs = s.required ? `${s.outputs}/${s.required}` : '-';
    const report = s.report ? `Yoink ${s.yoink ?? '(no stamp)'}` : s.started ? 'no report' : '';
    L.push(`${String(s.n).padStart(3)}  ${s.name.padEnd(nameW)}  ${outputs.padEnd(7)}  ${gate.padEnd(15)}  ${report}`.trimEnd());
  }
  if (st.secrets) L.push(`  secrets: FAIL (${st.secrets}): Y check lists them`);
  if (st.next) {
    const what = st.next.started ? `${st.next.failures} failure${st.next.failures === 1 ? '' : 's'}, see Y check --stage ${st.next.n}` : `read ${STAGES.find((x) => x.id === st.next.id).reference}`;
    L.push(`next: stage ${st.next.n}, ${st.next.name} (${what})`);
  } else if (st.check.ok) L.push('next: every required stage passes the gate');
  L.push(...rubric);
  if (st.stamps.length > 1) L.push(`warning: stage reports were written by ${st.stamps.length} Yoink versions (${st.stamps.join('; ')}): one run, different code and contracts`);
  if (!flags.browser) L.push('(canvas not loaded in a browser here; Y check does that)');

  emit(ctx, L, {
    run: runDir, stages: st.stages, help, next: st.next ? { n: st.next.n, id: st.next.id } : null,
    yoink_versions: st.stamps, secrets_failures: st.secrets,
    ledger: ledger.score, essential_gap: ledger.gap ?? null, rubric,
  });
  return 0;
}
