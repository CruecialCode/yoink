import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { checkReason, checkRun, rejudgeActions } from '../scripts/commands/check.mjs';
import { renderLedger } from '../scripts/commands/ledger.mjs';
import { loadRubric, renderReport, scoresDigest } from '../scripts/commands/rubric.mjs';
import { buildManifest } from '../scripts/commands/manifest.mjs';
import { FAKE } from './_helpers.mjs';
import { yoinkAsync } from './_spawn.mjs';
import { buildRun, copyRun, editJson, editText, put, putJson, readRunJson, reportText, BUILDER } from './_runs.mjs';
import { STAGES, reportPath } from '../scripts/lib/stages.mjs';

let BASE;
test.before(async () => { BASE = await buildRun(); });
test.after(() => fs.rmSync(BASE, { recursive: true, force: true }));

const check = (dir, opts = {}) => checkRun(dir, { browser: false, ...opts });
const failing = (r, stage) => r.failures.filter((f) => !stage || f.stage === stage);
const show = (r) => r.failures.map((f) => `${f.stage} ${f.file}: ${f.reason}`).join('\n');

describe('checkReason', () => {
  test('a short concrete reason is fine, stock excuses are not', () => {
    assert.match(checkReason(''), /no reason/);
    assert.equal(checkReason('Login required'), null);
    assert.match(checkReason('n/a'), /stock phrase/);
    for (const stock of ['Intentional, by design.', 'This is not applicable here at all.', 'Out of scope for now, not needed.',
      'It looks better this way, by design choice.', 'None. Not relevant. N/A. Deliberately so.']) {
      assert.match(checkReason(stock) ?? '', /stock phrase/, stock);
    }
    for (const good of ['the page makes one local read and shows nothing when it fails',
      'Intentional: the brand uses it on every page and the team defends it in the launch post',
      'REA is not installed here; the stylesheet was read directly']) {
      assert.equal(checkReason(good), null, good);
    }
  });
});

describe('the built run', () => {
  test('passes the gate, through the CLI, with the documented --json shape', async () => {
    const r = await yoinkAsync(['check', '--run', BASE, '--json', '--no-browser']);
    assert.equal(r.code, 0, r.stdout + r.stderr);
    const j = JSON.parse(r.stdout);
    assert.equal(j.ok, true, JSON.stringify(j.failures));
    assert.deepEqual(Object.keys(j).sort(), ['failures', 'ok', 'stages', 'warnings']);
    assert.deepEqual(j.stages.map((s) => s.id), STAGES.map((s) => s.id));
    assert.deepEqual(Object.keys(j.stages[0]).sort(), ['id', 'n', 'ok', 'started']);
    assert.ok(j.warnings.some((w) => /headless load not checked/.test(w.reason)), 'the canvas load that did not run is a warning');
  });

  test('a partial run only passes when checked through the completed stage', async () => {
    const half = await buildRun({ upTo: 'voice' });
    assert.equal((await check(half)).ok, false);
    const r = await check(half, { stage: 2 });
    assert.equal(r.ok, true, show(r));
    assert.deepEqual(r.stages.filter((s) => s.checked).map((s) => s.id), ['intake', 'team', 'voice']);
    const upto = await check(half, { stage: 'taste' });
    assert.ok(failing(upto, 'taste').some((f) => f.file === 'taste/tokens.json' && f.reason === 'missing'), show(upto));
    const cli = await yoinkAsync(['check', '--run', half, '--stage', '3', '--no-browser']);
    assert.equal(cli.code, 1);
    assert.match(cli.stdout, /^3 taste +taste\/tokens\.json: missing$/m);
    assert.match(cli.stdout, /^FAIL: \d+ failures? in 1 of 4 checked/m);
    const bad = await yoinkAsync(['check', '--run', half, '--stage', 'nine']);
    assert.equal(bad.code, 2);
    fs.rmSync(half, { recursive: true, force: true });
  });

  test('the empty skeleton init writes does not count as a stage having started', async () => {
    const dir = await buildRun({ upTo: 'intake' });
    putJson(dir, 'claims.json', { claims: [] });
    putJson(dir, 'parity-ledger.json', { version: 1, target: 'fixture', rows: [] });
    putJson(dir, 'screens/inventory.json', { rows: [] });
    const r = await check(dir);
    assert.deepEqual(r.stages.filter((s) => s.started).map((s) => s.id), ['intake']);
    assert.equal(r.ok, false, show(r));
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

// Each case breaks one thing in a copy of the built run, expects a failure in its stage whose
// file and reason match, then restores the files it touched from the built run and expects a pass.
const CASES = [
  // every stage
  ['a missing output', 'taste', ['taste/summary.md'], (d) => fs.rmSync(path.join(d, 'taste/summary.md')), /taste\/summary\.md: missing/],
  ['an empty output', 'team', ['team.md'], (d) => put(d, 'team.md', '\n'), /team\.md: empty/],
  ['a report without the Yoink: field', 'voice', [reportPath('voice')], (d) => editText(d, reportPath('voice'), (t) => t.replace(/Yoink: [^\n]*/, 'Yoink: soon.')), /Yoink:/],
  ['a report without one of the five headings', 'team', [reportPath('team')], (d) => editText(d, reportPath('team'), (t) => t.replace('## Unknowns', '## Open')), /no "## Unknowns" section/],
  ['an instruments table without an available instrument', 'intake', [reportPath('intake')], (d) => editText(d, reportPath('intake'), (t) => t.replace(/^\| node .*\n/m, '')), /no row for node/],
  ['an instrument row that is neither yes nor no', 'intake', [reportPath('intake')], (d) => editText(d, reportPath('intake'), (t) => t.replace('| node | yes |', '| node | maybe |')), /node: Used is "maybe"/],
  ['an instrument not used, with a stock reason', 'intake', [reportPath('intake')], (d) => editText(d, reportPath('intake'), (t) => t.replace(/\| node \| yes \| [^|]*\|/, '| node | no | not needed, out of scope |')), /instrument node not used: .*stock phrase/],
  ['an instrument row with an empty third cell', 'intake', [reportPath('intake')], (d) => editText(d, reportPath('intake'), (t) => t.replace(/\| node \| yes \| [^|]*\|/, '| node | yes |  |')), /third cell is empty/],
  ['placeholder text in an output', 'spec', ['plan.md'], (d) => editText(d, 'plan.md', (t) => t.replace('## Risks\n', '## Risks\nTODO\n')), /plan\.md: placeholder text "TODO"/],
  ['a template placeholder left in a report', 'build', [reportPath('build')], (d) => editText(d, reportPath('build'), (t) => t.replace('Fixture', '<target>')), /placeholder text "<target>"/],
  // intake
  ['a target.yaml that does not validate', 'intake', ['target.yaml'], (d) => editText(d, 'target.yaml', (t) => t.replace('kind: web', 'kind: spaceship')), /target\.yaml: .*kind "spaceship"/],
  // team
  ['two linked quotes and no reason', 'team', ['team.md'], (d) => editText(d, 'team.md', (t) => t.replace('https://example.org/fixture/notes#empty', 'the notes')), /2 blockquotes followed by an https:\/\/ link/],
  ['"Few quotes:" with a stock reason', 'team', ['team.md'], (d) => editText(d, 'team.md', (t) => t.replace('https://example.org/fixture/notes#empty', 'the notes').replace('## Intent', 'Few quotes: not applicable.\n\n## Intent')), /Few quotes: .*stock phrase/],
  ['an Intent list without its Motif line', 'team', ['team.md'], (d) => editText(d, 'team.md', (t) => t.replace(/^- Motif:.*\n/m, '')), /## Intent has no Motif line/],
  ['an Intent line with neither a link nor Not found:', 'team', ['team.md'], (d) => editText(d, 'team.md', (t) => t.replace(/^(- Hero:.*?) \(https:[^)]*\)$/m, '$1')), /the Hero line has neither/],
  ['Design credits with neither a link nor Not found:', 'team', ['team.md'], (d) => editText(d, 'team.md', (t) => t.replace(' (https://example.org/fixture/notes).\n\n## In their words', '.\n\n## In their words')), /## Design credits has neither/],
  ['a team.md without a heading of the stage 1 reference', 'team', ['team.md'], (d) => editText(d, 'team.md', (t) => t.replace('## Series and templates', '## Series')), /no "## Series and templates" section/],
  ['no claims and no none_found', 'team', ['claims.json'], (d) => putJson(d, 'claims.json', { claims: [], note: 'x' }), /claims\.json: no claims, and no "none_found"/],
  ['none_found with a stock reason', 'team', ['claims.json'], (d) => putJson(d, 'claims.json', { claims: [], none_found: 'none' }), /none_found: .*stock phrase/],
  // voice
  ['a voice item with two quotes', 'voice', ['voice/voice.json', 'voice/loved.md'], (d) => editJson(d, 'voice/voice.json', (v) => { v.items[0].quotes.pop(); }), /love-one-button: 2 quotes/],
  ['loved.md out of date with voice.json', 'voice', ['voice/loved.md'], (d) => editText(d, 'voice/loved.md', (t) => `${t}\nedited by hand\n`), /voice\/loved\.md: out of date/],
  // taste
  ['a token named after the source', 'taste', ['taste/tokens.json'], (d) => editJson(d, 'taste/tokens.json', (t) => { t.color['fixture-ink'] = t.color.ink; }), /color\.fixture-ink: the name contains "fixture"/],
  ['a token name that is not kebab-case', 'taste', ['taste/tokens.json'], (d) => editJson(d, 'taste/tokens.json', (t) => { t.color.inkSoft = t.color.ink; }), /color\.inkSoft: the name is not kebab-case/],
  ['three colour tokens', 'taste', ['taste/tokens.json'], (d) => editJson(d, 'taste/tokens.json', (t) => { t.color = { ground: t.color.ground, ink: t.color.ink, line: t.color.line }; }), /3 colour tokens; at least four/],
  ['a token without how', 'taste', ['taste/tokens.json'], (d) => editJson(d, 'taste/tokens.json', (t) => { delete t.color.ink.how; }), /color\.ink: how "" is not one of/],
  ['an inferred token without an image', 'taste', ['taste/tokens.json'], (d) => editJson(d, 'taste/tokens.json', (t) => { t.color.ink.how = 'inferred'; }), /color\.ink: an inferred token needs an image/],
  ['a group that is not one of the fixed groups', 'taste', ['taste/tokens.json'], (d) => editJson(d, 'taste/tokens.json', (t) => { t.colour = {}; }), /group "colour" is not one of/],
  ['two rules', 'taste', ['taste/rules.md'], (d) => editText(d, 'taste/rules.md', (t) => t.replace(/^- The toast.*\n- Radius.*\n/m, '')), /2 rules under "Rules:"; 3 to 8/],
  ['a rule without a number', 'taste', ['taste/rules.md'], (d) => editText(d, 'taste/rules.md', (t) => t.replace(/^- Radius.*$/m, '- Rounded corners on every control and card')), /rule 4 has no number/],
  ['a rule over 140 characters', 'taste', ['taste/rules.md'], (d) => editText(d, 'taste/rules.md', (t) => t.replace(/^- Radius.*$/m, `- Radius 6 px ${'and more words '.repeat(10)}`)), /rule 4 is \d+ characters; at most 140/],
  ['rules without Avoid', 'taste', ['taste/rules.md'], (d) => editText(d, 'taste/rules.md', (t) => t.replace(/^Avoid:.*$/m, '')), /no "Avoid:" line/],
  ['a canvas without its signature piece', 'taste', ['taste/canvas/index.html'], (d) => editText(d, 'taste/canvas/index.html', (t) => t.replace('data-kind="signature"', 'data-kind="element"')), /0 signature pieces/],
  ['a summary of two lines', 'taste', ['taste/summary.md'], (d) => editText(d, 'taste/summary.md', (t) => t.replace(/^3\..*\n/m, '')), /2 numbered lines; exactly three/],
  ['a summary whose second line has no number', 'taste', ['taste/summary.md'], (d) => editText(d, 'taste/summary.md', (t) => t.replace(/^2\..*$/m, '2. Near-white ground, one black button; the toast rises.')), /the second line carries no number/],
  ['styles.css without css.json', 'taste', ['taste/measure/styles.css'], (d) => put(d, 'taste/measure/styles.css', 'body { color: #171717; }\n'), /css\.json: missing while taste\/measure\/styles\.css exists/],
  ['no contact sheet', 'taste', ['taste/contact-sheet.png'], (d) => fs.rmSync(path.join(d, 'taste/contact-sheet.png')), /taste\/contact-sheet\.png: missing/],
  // intent
  ['an intent item without a class', 'intent', ['intent/intent-map.json'], (d) => editJson(d, 'intent/intent-map.json', (m) => { m.items[3].class = null; }), /loved-love-one-button: no class/],
  ['slop with a catalog hit alone', 'intent', ['intent/intent-map.json'], (d) => editJson(d, 'intent/intent-map.json', (m) => { m.items.push({ id: 'pattern-x', kind: 'layout', subject: 'three cards', class: 'slop', soul: null, rows: [], evidence: [{ type: 'catalog', ref: 'intent/slop-candidates.json' }], slop: 'layout-icon-card-row', judge: null, note: '' }); }), /pattern-x: slop needs two of/],
  ['a slop item deferred with a stock reason', 'intent', ['intent/intent-map.json'], (d) => editJson(d, 'intent/intent-map.json', (m) => { m.items[1].deferred = 'out of scope'; }), /motion-toast-rise: deferred: .*stock phrase/],
  ['no slop candidates file', 'intent', ['intent/slop-candidates.json'], (d) => fs.rmSync(path.join(d, 'intent/slop-candidates.json')), /intent\/slop-candidates\.json: missing/],
  // build
  ['a build.md heading with nothing under it', 'build', ['build.md'], (d) => editText(d, 'build.md', (t) => t.replace(/## Auth\n[^\n]*\n/, '## Auth\n\n')), /## Auth is empty/],
  ['a claim without a verdict', 'build', ['claims.json'], (d) => editJson(d, 'claims.json', (c) => { c.claims[0].verdict = null; }), /c-01: verdict "null"/],
  ['a verified claim whose evidence does not exist', 'build', ['claims.json'], (d) => editJson(d, 'claims.json', (c) => { c.claims[0].evidence[0].ref = 'raw/rea/none.json'; }), /c-01: evidence raw\/rea\/none\.json does not exist/],
  ['a report with no rea row', 'build', [reportPath('build')], (d) => editText(d, reportPath('build'), (t) => t.replace(/^\| rea .*\n/m, '')), /no rea row/],
  ['rea not used, with a stock reason', 'build', [reportPath('build')], (d) => editText(d, reportPath('build'), (t) => t.replace(/^\| rea .*$/m, '| rea | no | not applicable, by design |')), /rea not used: .*stock phrase/],
  ['an unparsable api/endpoints.json', 'build', ['api/endpoints.json'], (d) => put(d, 'api/endpoints.json', '{"endpoints": ['), /api\/endpoints\.json: does not parse as JSON/],
  // capture
  ['an inventory row still planned', 'capture', ['screens/inventory.json', 'screens/manifest.json'], (d) => editJson(d, 'screens/inventory.json', (i) => { i.rows[6].status = 'planned'; i.rows[6].reason = null; }), /home\.error is still planned/],
  ['an n/a row whose reason is n/a', 'capture', ['screens/inventory.json'], (d) => editJson(d, 'screens/inventory.json', (i) => { i.rows[6].reason = 'n/a'; }), /home\.error \(n\/a\): .*stock phrase/],
  ['a motion row without a description', 'capture', ['screens/inventory.json'], (d) => editJson(d, 'screens/inventory.json', (i) => { i.rows[4].term = ''; }), /toast-enter: .*term/],
  ['an interaction row without a term', 'capture', ['screens/inventory.json'], (d) => editJson(d, 'screens/inventory.json', (i) => { delete i.rows[5].term; }), /toast-count: a interaction row needs a term/],
  ['a captured motion row without a measured value', 'capture', ['screens/inventory.json'], (d) => editJson(d, 'screens/inventory.json', (i) => { i.rows[4].value = 'smooth'; }), /toast-enter: captured, but its value "smooth" has no measured number/],
  ['a manifest whose shot file is gone', 'capture', ['screens/shots/about.default.desktop.png'], (d) => fs.rmSync(path.join(d, 'screens/shots/about.default.desktop.png')), /dropped about\.default\.desktop/],
  ['a manifest that does not match the captures', 'capture', ['screens/manifest.json'], (d) => editJson(d, 'screens/manifest.json', (m) => { m.shots[0].width = 999; }), /screens\/manifest\.json: does not match/],
  ['a motion entry without a duration', 'capture', ['screens/manifest.json', 'screens/captures.jsonl'], (d) => {
    editJson(d, 'screens/manifest.json', (m) => { delete m.motion[0].duration_ms; });
    editText(d, 'screens/captures.jsonl', (t) => t.replace('"duration_ms":400,', ''));
  }, /motion toast-enter\.desktop has no measured duration_ms/],
  ['an empty action log', 'capture', ['actions.jsonl'], (d) => put(d, 'actions.jsonl', ''), /actions\.jsonl: empty/],
  ['an allowed delete that target.yaml does not permit', 'capture', ['actions.jsonl'], (d) => fs.appendFileSync(path.join(d, 'actions.jsonl'), `${JSON.stringify({ stage: 6, instrument: 'cua-driver', account: 'none', action: 'act', class: 'delete', decision: 'allowed', label: 'empty the trash', ack: null })}\n`), /line 3: act \(delete\) was allowed, but target\.yaml blocks it now: mutations: deny, class delete/],
  ['an allowed read whose element trips the tripwire', 'capture', ['actions.jsonl'], (d) => fs.appendFileSync(path.join(d, 'actions.jsonl'), `${JSON.stringify({ stage: 6, instrument: 'yoink-drive', account: 'none', action: 'click', on: 'css=#x', class: 'read', decision: 'allowed', label: null, ack: null, element: { role: 'button', name: 'Delete account', text: 'Delete account' } })}\n`), /click on css=#x \(read\) was allowed, but target\.yaml blocks it now: tripwire: "delete"/],
  // spec
  ['a ledger row whose evidence does not exist', 'spec', ['parity-ledger.json', 'parity-ledger.md'], (d) => {
    const l = editJson(d, 'parity-ledger.json', (x) => { x.rows.find((r) => r.id === 'backend-get-api-items').source.evidence[0].ref = 'raw/net/missing.jsonl'; });
    put(d, 'parity-ledger.md', renderLedger(l));
  }, /backend-get-api-items: source evidence raw\/net\/missing\.jsonl does not exist/],
  ['a manifest probe no row checks', 'spec', ['parity-ledger.json', 'parity-ledger.md'], (d) => {
    const l = editJson(d, 'parity-ledger.json', (x) => { x.rows = x.rows.filter((r) => r.id !== 'data-toast-count-desktop'); });
    put(d, 'parity-ledger.md', renderLedger(l));
  }, /probe toast-count\.desktop is not the check\.ref of any row/],
  ['a soul decision without a protected row', 'spec', ['parity-ledger.json', 'parity-ledger.md'], (d) => {
    const l = editJson(d, 'parity-ledger.json', (x) => { for (const r of x.rows) if (r.soul === 'soul-toast-rise') { r.protected = false; r.soul = null; } });
    put(d, 'parity-ledger.md', renderLedger(l));
  }, /soul-toast-rise: soul decision with no protected row/],
  ['a complaint without a disposition', 'spec', ['voice/voice.json', 'voice/complaints.md'], (d) => editJson(d, 'voice/voice.json', (v) => { v.items[1].disposition = null; }), /complaint-no-dark-mode: disposition "null"/],
  ['a complaint disposed with a stock reason', 'spec', ['voice/voice.json', 'voice/complaints.md'], (d) => editJson(d, 'voice/voice.json', (v) => { v.items[1].reason = 'out of scope, not needed here'; }), /complaint-no-dark-mode: disposition out-of-scope: .*stock phrase/],
  ['an idealization change that cites nothing', 'spec', ['idealize.json', 'idealize.md'], (d) => editJson(d, 'idealize.json', (p) => { p.changes.push({ id: 'ideal-softer-ink', title: 'Softer ink', cites: [], rows: ['token-color-ink'], protects: [], replacement: { value: '#222', drawn_from: 'color.ink-soft' }, why: 'the ink reads a little heavy against the near-white ground', status: 'planned' }); }), /ideal-softer-ink: cites no reason/],
  ['idealize.md out of date', 'spec', ['idealize.md'], (d) => editText(d, 'idealize.md', (t) => `${t}\nedited\n`), /idealize\.md: out of date/],
  ['a plan.md without Risks', 'spec', ['plan.md'], (d) => editText(d, 'plan.md', (t) => t.replace('## Risks', '## Worries')), /plan\.md: no "## Risks" section/],
  ['a seams.md without Accepted breaches', 'spec', ['seams.md'], (d) => editText(d, 'seams.md', (t) => t.replace('## Accepted breaches', '## Exceptions')), /seams\.md: no "## Accepted breaches" section/],
  ['an accepted breach with a stock reason', 'spec', ['seams.md'], (d) => editText(d, 'seams.md', (t) => t.replace('- (none)', '- pills: looks better')), /accepted breach pills: .*stock phrase/],
  ['a clone folder that fails the layer lint', 'spec', ['clone'], (d) => {
    putJson(d, 'clone/yoink.clone.json', { stack: 'web', layers: {}, names_forbidden: ['fixture'] });
    putJson(d, 'clone/copy/catalog.json', {});
    put(d, 'clone/seams.md', '## Seams\n| id | intent | layer | where | status |\n|---|---|---|---|---|\n');
    put(d, 'clone/components/card.css', '.card { color: #ff0000; }\n');
  }, /clone\/components\/card\.css:1: L1 /],
  ['a yoink-allow with a stock reason', 'spec', ['clone'], (d) => {
    putJson(d, 'clone/yoink.clone.json', { stack: 'web', layers: {}, names_forbidden: ['fixture'] });
    putJson(d, 'clone/copy/catalog.json', {});
    put(d, 'clone/seams.md', '## Seams\n| id | intent | layer | where | status |\n|---|---|---|---|---|\n');
    put(d, 'clone/components/card.css', '.card { color: #ff0000; } /* yoink-allow: intentional */\n');
  }, /yoink-allow on line 1: .*stock phrase/],
  ['a spec review judged by the family that wrote the spec', 'spec', ['rubric/spec-scores.json', 'rubric/spec-review.md'], (d) => {
    const s = readRunJson(d, 'rubric/scores.json');
    for (const dim of s.dimensions) dim.judge.model = 'claude-sonnet-5-5';
    putJson(d, 'rubric/spec-scores.json', { ...s, mode: 'spec' });
    put(d, 'rubric/spec-review.md', '# Spec review\n## Verdict\nx\n');
  }, /fidelity: judge claude-sonnet-5-5 is the same family \(anthropic\) as ruled_by/],
  // parity
  ['a parity score that no longer matches the ledger', 'parity', ['parity/score.json'], (d) => editJson(d, 'parity/score.json', (s) => { s.matched -= 1; }), /parity\/score\.json: does not match the ledger now/],
  ['a judge from the builder\'s family', 'parity', ['parity/round-1/judge.md'], (d) => editText(d, 'parity/round-1/judge.md', (t) => t.replace('Judge: gpt-5.5', 'Judge: claude-sonnet-5-5')), /judge claude-sonnet-5-5 is the same family \(anthropic\)/],
  ['a judge of unknown family', 'parity', ['parity/round-1/judge.md'], (d) => editText(d, 'parity/round-1/judge.md', (t) => t.replace('Judge: gpt-5.5', 'Judge: claud-opus')), /judge "claud-opus" is a model of unknown family/],
  ['clone.built_by unset', 'parity', ['target.yaml'], (d) => editText(d, 'target.yaml', (t) => t.replace(`built_by: ${BUILDER}`, 'built_by: null')), /clone\.built_by is unset/],
  ['loosened thresholds the report does not mention', 'parity', ['parity/round-1/report.json'], (d) => editJson(d, 'parity/round-1/report.json', (r) => { r.thresholds.loosened = true; }), /loosened thresholds and the report does not say so/],
  ['a rubric dimension without a judge', 'parity', ['rubric/scores.json', 'rubric/report.md'], (d) => editJson(d, 'rubric/scores.json', (s) => { s.dimensions[2].judge = null; }), /slop: no judge score/],
  ['an empty verdict disguised as valid JSON', 'parity', ['rubric/scores.json'], (d) => putJson(d, 'rubric/scores.json', false), /rubric\/scores\.json: .*dimensions/],
  ['a rubric report older than its scores', 'parity', ['rubric/scores.json'], (d) => editJson(d, 'rubric/scores.json', (s) => { s.at = '2026-12-11T00:00:00Z'; }), /rubric\/report\.md: not current/],
  ['no parity round', 'parity', ['parity/round-1'], (d) => fs.rmSync(path.join(d, 'parity/round-1'), { recursive: true }), /no parity\/round-N\/report\.json/],
  // ours
  ['a seam neither applied nor deferred with a reason', 'ours', [reportPath('ours'), 'seams.md'], (d) => {
    put(d, reportPath('ours'), reportText(STAGES.find((s) => s.id === 'ours')));
    editText(d, 'seams.md', (t) => t.replace('|---|---|---|---|---|', '|---|---|---|---|---|\n| brand | our name | copy | copy/catalog.json | deferred: later |'));
  }, /seam brand deferred: .*stock phrase/],
  ['a restraint breach nobody accepted', 'ours', [reportPath('ours'), 'parity/measure/digest.json'], (d) => {
    put(d, reportPath('ours'), reportText(STAGES.find((s) => s.id === 'ours')));
    editJson(d, 'parity/measure/digest.json', (g) => { g.counts.pills = 3; });
  }, /restraint: pills is 3 on the clone against 0 on the source/],
  // the whole folder
  ['a token in a committed file', 'secrets', ['team.md'], (d) => editText(d, 'team.md', (t) => `${t}\nkey ${FAKE.github()}\n`), /team\.md: github/],
  ['a forbidden file kind', 'secrets', ['screens/session.har'], (d) => put(d, 'screens/session.har', '{}'), /screens\/session\.har: forbidden-file/],
];

describe('every rule fails on a broken run and passes when fixed', { concurrency: 8 }, () => {
  for (const [name, stage, files, breakIt, expect] of CASES) {
    test(`${stage}: ${name}`, async () => {
      const dir = copyRun(BASE);
      try {
        await breakIt(dir);
        const r = await check(dir);
        assert.equal(r.ok, false, `${name}: expected a failure`);
        const hit = failing(r, stage).some((f) => expect.test(`${f.file}: ${f.reason}`));
        assert.ok(hit, `${name}: no ${stage} failure matching ${expect}\n${show(r)}`);
        for (const f of files) {
          const src = path.join(BASE, f);
          fs.rmSync(path.join(dir, f), { recursive: true, force: true });
          if (fs.existsSync(src)) fs.cpSync(src, path.join(dir, f), { recursive: true });
        }
        const fixed = await check(dir);
        assert.equal(fixed.ok, true, `${name}: still failing once fixed\n${show(fixed)}`);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });
  }
});

describe('the rules around the rules', { concurrency: 4 }, () => {
  test('a spec-only run asks for no clone, no parity stage, and ends with a judged spec review', async () => {
    const run = copyRun(await buildRun({ upTo: 'spec' }));
    editText(run, 'target.yaml', (y) => y.replace(/^clone:\n/m, 'clone:\n  build: false\n'));
    fs.rmSync(path.join(run, 'clone'), { recursive: true, force: true });
    let r = await checkRun(run, { stage: 'spec', browser: false });
    const about = (re) => r.failures.filter((f) => re.test(f.file + ' ' + f.reason));
    assert.deepEqual(about(/clone|scaffold|yoink\.clone/i).filter((f) => !/spec/.test(f.file)), [], 'nothing about the clone');
    assert.equal(about(/spec-scores\.json/).length, 1, 'the spec review is required: ' + JSON.stringify(r.failures.map((f) => f.reason)));
    assert.deepEqual((await checkRun(run, { stage: 'spec', browser: false, specReview: false })).failures, [], 'the rubric counts gate failures without the review itself');
    r = await checkRun(run, { browser: false });
    const parity = r.stages.find((s) => s.id === 'parity');
    assert.equal(parity.checked, false);
    assert.equal(parity.in_run, false);
    assert.equal(r.stages.find((s) => s.id === 'spec').in_run, true);
  });

  test('a run that will build a clone is not failed for spec scores nobody judged', async () => {
    const run = copyRun(await buildRun({ upTo: 'spec' }));
    putJson(run, 'rubric/spec-scores.json', { mode: 'spec', dimensions: [{ id: 'fidelity', computed: { score: 10 } }] });
    const r = await checkRun(run, { stage: 'spec', browser: false });
    assert.deepEqual(r.failures.filter((f) => /spec-(scores|review)/.test(f.file)), []);
  });

  test('"Few quotes:" with a real reason stands in for the third linked quote', async () => {
    const dir = copyRun(BASE);
    editText(dir, 'team.md', (t) => t.replace('https://example.org/fixture/notes#empty', 'the notes')
      .replace('## Intent', 'Few quotes: the team wrote two posts in total and both are quoted above\n\n## Intent'));
    const r = await check(dir);
    assert.equal(r.ok, true, show(r));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('the action log skips our own clone, blocked, observed and simulated entries, and re-judges with the ack', () => {
    const target = { accounts: [{ id: 'none', kind: 'none' }], safety: { mutations: 'deny', allow: [], allow_accounts: [] } };
    const entries = [
      { account: 'clone', class: 'delete', decision: 'allowed' },
      { account: 'none', class: 'delete', decision: 'blocked' },
      { account: 'none', class: 'write', decision: 'observed' },
      { account: 'none', class: 'send', decision: 'simulated' },
      { account: 'none', class: 'read', decision: 'allowed', label: 'open the Share menu to read it', ack: 'opens a menu, shares nothing' },
      { account: 'none', class: 'read', decision: 'allowed', label: 'open the Share menu to read it', ack: null },
      { account: 'none', class: 'net-write', decision: 'allowed' },
    ];
    const bad = rejudgeActions(entries, target);
    assert.deepEqual(bad.map((b) => b.line), [6, 7]);
    assert.match(bad[0].reason, /tripwire: "share"/);
    assert.match(bad[1].reason, /class "net-write" is not one of/);
  });

  test('the same reason word for word on more than three items is a warning', async () => {
    const dir = copyRun(BASE);
    editJson(dir, 'screens/inventory.json', (inv) => {
      for (const s of ['loading', 'offline', 'partial']) {
        inv.rows.push({ id: `home.${s}`, screen: 'home', state: s, kind: 'state', how: '', status: 'n/a', reason: 'the page makes one local read and shows nothing when it fails' });
      }
    });
    buildManifest(dir, 'source');
    const r = await check(dir);
    assert.equal(r.ok, true, show(r));
    assert.ok(r.warnings.some((w) => w.file === 'screens/inventory.json' && /word for word on 4 items/.test(w.reason)), JSON.stringify(r.warnings));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('a run skips raw/ in the secret scan; a promoted folder (no raw/, not self-ignoring) is scanned whole', async () => {
    const dir = copyRun(BASE);
    put(dir, 'raw/net/home.source.jsonl', `{"auth": "${FAKE.bearer()}"}\n`);
    assert.equal((await check(dir)).ok, true);
    fs.renameSync(path.join(dir, 'raw'), path.join(dir, 'raw-kept'));
    fs.rmSync(path.join(dir, '.gitignore'));
    const r = await check(dir);
    assert.ok(failing(r, 'secrets').some((f) => f.file.startsWith('raw-kept/')), show(r));
    assert.equal(r.promoted, true);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('a failing verdict blocks delivery even with a current report', async (t) => {
    const dir = copyRun(BASE);
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    editJson(dir, 'rubric/scores.json', (s) => { s.dimensions[0].judge.score = 1; });
    const r = await yoinkAsync(['rubric', 'report', '--run', dir, '--no-browser']);
    assert.equal(r.code, 1);
    assert.match(show(await check(dir)), /fidelity: 1 is below/);
  });

  test('a matching report digest and a saved pass cannot overrule the grades', async (t) => {
    const dir = copyRun(BASE);
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const scores = editJson(dir, 'rubric/scores.json', (s) => { s.dimensions[0].judge.score = 0; });
    const digest = scoresDigest(fs.readFileSync(path.join(dir, 'rubric/scores.json')));
    put(dir, 'rubric/report.md', renderReport(scores, loadRubric(dir), 'parity', digest, 'Fixture'));
    assert.match(show(await check(dir)), /fidelity: 0 is below the bar of 9/);
    editText(dir, 'target.yaml', (y) => y.replace(/^clone:\n/m, 'clone:\n  build: false\n'));
    putJson(dir, 'rubric/spec-scores.json', { ...scores, mode: 'spec' });
    assert.match(show(await check(dir)), /spec-scores\.json: fidelity: 0 is below the bar of 9/);
  });

  test('changing the measured clone invalidates the old score in the same round', async (t) => {
    const dir = copyRun(BASE);
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    editJson(dir, 'parity/measure/digest.json', (digest) => {
      digest.counts.pills = 30;
      digest.counts.shadows = 30;
    });
    assert.match(show(await check(dir)), /restraint: .*below the bar/);
  });

  test('an unverified essential blocks parity even when all seven grades pass', async (t) => {
    const dir = copyRun(BASE);
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const l = editJson(dir, 'parity-ledger.json', (x) => {
      const row = x.rows.find((r) => r.kind === 'token' && !r.protected);
      row.priority = 'P0';
      row.status = 'built';
    });
    put(dir, 'parity-ledger.md', renderLedger(l));
    await yoinkAsync(['ledger', 'score', '--run', dir]);
    const r = await yoinkAsync(['rubric', 'report', '--run', dir, '--no-browser']);
    assert.match(r.stdout, /FAIL: 7 of 7/);
    assert.match(show(await check(dir)), /1 essential .*unverified/);
  });

  test('a new comparison cannot reuse the previous review', async (t) => {
    const dir = copyRun(BASE);
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    putJson(dir, 'parity/round-2/report.json', { ...readRunJson(dir, 'parity/round-1/report.json'), round: 2 });
    assert.match(show(await check(dir)), /round 2/);
    const r = await yoinkAsync(['rubric', 'report', '--run', dir, '--no-browser']);
    assert.equal(r.code, 1);
    assert.match(r.stdout, /no judge score/);
  });

  test('the human output groups failures by stage, then warnings, then one total line', async () => {
    const dir = copyRun(BASE);
    fs.rmSync(path.join(dir, 'taste/summary.md'));
    editJson(dir, 'screens/inventory.json', (i) => { i.rows[6].reason = 'n/a'; });
    const r = await yoinkAsync(['check', '--run', dir, '--no-browser']);
    assert.equal(r.code, 1);
    const lines = r.stdout.trim().split('\n');
    assert.match(lines[0], /^check .*: stages 0, 1, 2, 3, 4, 5, 6, 7, 8$/);
    const t = lines.findIndex((l) => /^3 taste /.test(l));
    const c = lines.findIndex((l) => /^6 capture /.test(l));
    const w = lines.indexOf('warnings:');
    assert.ok(t > 0 && c > t && w > c, r.stdout);
    assert.match(lines.at(-1), /^FAIL: 2 failures in 2 of 9 checked, 1 warning$/);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('a reusable study', () => {
  test('its scope is explicit, even if a clone run is selected', async () => {
    const args = ['check', '--study', 'examples/hover-gap'];
    const status = await yoinkAsync(['status', '--run', 'examples/hover-gap']);
    assert.equal(status.code, 2);
    assert.match(status.stderr, /Y check --study/);
    const mixed = await yoinkAsync([...args, '--stage', '7']);
    assert.equal(mixed.code, 2);
    assert.match(mixed.stderr, /study.*alone/);
    const missing = await yoinkAsync([...args, '--json'], { env: { PATH: '', YOINK_RUN: BASE } });
    assert.equal(missing.code, 1);
    assert.deepEqual(JSON.parse(missing.stdout).failures, ['Ghost CLI unavailable. Put ghost on PATH.']);
  });

  test('guidance cannot cite itself and a direct source needs no index', async (t) => {
    const dir = copyRun('examples/hover-gap');
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const inspect = async (text) => {
      put(dir, 'DECONSTRUCTION.md', text);
      const r = await yoinkAsync(['check', '--study', dir, '--json'], { env: { PATH: '' } });
      return JSON.parse(r.stdout).failures.filter((f) => f.includes('source'));
    };
    assert.equal((await inspect('[claim](.ghost/brand.md) and [self](./DECONSTRUCTION.md)')).length, 1);
    assert.deepEqual(await inspect('See https://example.com. No RECON.md needed.'), []);
    put(dir, 'evidence.txt', 'Observed on the first try');
    assert.deepEqual(await inspect('[session](evidence.txt)'), []);
  });

  test('a missing source and private material both block handoff without printing the finding', async (t) => {
    const dir = copyRun('examples/hover-gap');
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    put(dir, 'DECONSTRUCTION.md', 'Trust me. See RECON.md');
    put(dir, '.ghost/draft.md', 'Someone <private' + '@real-customer.org>');
    const r = await yoinkAsync(['check', '--study', dir]);
    assert.equal(r.code, 1);
    assert.match(r.stdout, /source/);
    assert.match(r.stdout, /draft.md/);
    assert.doesNotMatch(r.stdout + r.stderr, /private@/);
  });
});
