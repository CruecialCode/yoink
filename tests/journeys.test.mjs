import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { blank, encodePng } from '../scripts/lib/png.mjs';
import { makeRun, yoink } from './_helpers.mjs';

function run() {
  const dir = makeRun('name: Fixture\nslug: fixture\nkind: web\n');
  const pin = (file, data) => {
    const p = path.join(dir, file);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    const bytes = Buffer.isBuffer(data) ? data : JSON.stringify(data);
    fs.writeFileSync(p, bytes);
    return { file, sha256: createHash('sha256').update(bytes).digest('hex') };
  };
  const command = (code, ...args) => {
    const r = yoink(['journeys', ...args, '--run', dir, '--json']);
    assert.equal(r.code, code, r.stderr + r.stdout.slice(0, 450));
    return JSON.parse(r.stdout);
  };
  pin('parity-ledger.json', { rows: [{ id: 'cursor', title: 'Presence' }, { id: 'show', screen: 'live' }, { id: 'table' }] });
  let n = 0;
  const frame = (d = 1) => pin('raw/' + (++n) + '.png', encodePng(blank(128*d, 108*d, [n, 0, 0, 255])));
  const state = { role: 'teacher', route: 'roster', mode: 'edit', focus: 'line-two', zoom: 1 };
  const target = { channel: 'installed', binary: 'a'.repeat(64) };
  const measure = (v, overrides = {}) => {
    const launch = pin(v.file + '.launch', { ...target, frames: [v.sha256] });
    v.measure = pin(v.file + '.json', { ...v, measure: undefined, frame: v.sha256, method: 'Measure on the original grid', tops: [28,28 + v.pitch],
      origin: 'viewport', state, landmark: [4,28,100,60], ink: [6,32,72,56], clip: [4,29,80,60], overlays: [], launch, ...overrides });
    return v;
  };
  const view = dpr => measure({ ...frame(dpr), dpr, pitch: 34, chrome: 26, text: 14, rows: 2 });
  const screen = { row: 'table', anchor: 'first two learner rows', state, width: 128, height: 108, source: view(2), candidate: view(1) };
  const events = ['before','watch','change','receive','reconnect','deny','revoke','denied'].map((kind, i) => {
    const role = ['actor','observer','actor','observer','observer','outsider','actor','observer'][i];
    return { ...frame(), kind, role, session: 's-' + role, account: 'a-' + role, object: 'doc', ms: i,
      change: 'edit', result: 'observed the expected result', reloaded: false, access: false };
  });
  const plan = { rows: ['cursor'], source: pin('raw/article', 'pinned source'), actor: 'owner of the course', observer: 'an invited editor',
    anchor: 'first text field', action: 'replace the first sentence', expect: 'new text visible immediately',
    recovery: 'rejoin the same draft', denial: 'revoke editor and verify refusal' };
  const manifest = { target, shared: [plan, { rows: ['show'], exclude: 'the event is a recorded replay' }], density: [screen] };
  const check = (code, stage = 8) => {
    if (+stage === 8) plan.trace = pin('raw/events.json', { events });
    pin('recon/journeys.json', manifest);
    return command(code, 'check', '--stage', String(stage));
  };
  return { command, plan, check, screen, measure, events, manifest, dir, pin, frame };
}

test('next-visit receipts need source language, an explicit visit, identity, same cause and fresh refusal', () => {
  const r = run();
  const visitEvidence = 'On their next visit to My courses the grade appears under the title.';
  Object.assign(r.plan, { rows: ['table'], delivery: 'next-visit', visitEvidence, route: 'courses',
    source: r.pin('raw/visit', visitEvidence), expect: 'learner sees the grade in their library' });
  r.manifest.shared.push({ rows: ['cursor'], exclude: 'static screenshot of a participant list' });
  assert.equal(r.check(0,7).counts.planned, 1);
  assert.match(r.check(1).issues.join(), /ordered events/);
  const visit = { ...r.events[3], ...r.frame(), kind: 'visit', input: 'Open My courses in the left rail' };
  r.events.splice(3,0,visit);
  r.events.forEach((e, i) => { e.ms = i; e.route = 'courses'; });
  assert.equal(r.check(0).counts.traces, 1);
  visit.input = '';
  visit.change = 'earlier';
  visit.account = 'other';
  r.events[4].reloaded = true;
  r.events[5].route = 'unrelated';
  r.events[8].access = true;
  const result = r.check(1);
  assert.equal(result.counts.traces, 0);
  for (const msg of ['navigation input','same change','changed identity','without reload','planned destination','refusal'])
    assert.ok(result.issues.join().includes(msg), msg);
  r.plan.visitEvidence = 'Not a source quotation';
  assert.match(r.check(1,7).issues.join(), /exact passage/);
  r.plan.visitEvidence = visitEvidence;
  r.plan.expect = 'Co-edit text in real time';
  assert.match(r.check(1,7).issues.join(), /synchronous outcome/);
  r.plan.delivery = 'anytime';
  assert.match(r.check(1,7).issues.join(), /unknown delivery contract/);
});

test('role changes surface as investigation leads without imposing a synchronous delivery promise', () => {
  const r = run();
  r.pin('parity-ledger.json', { rows: [
    { id: 'cursor', title: 'Presence' }, { id: 'show', screen: 'live' },
    { id: 'table', title: 'Edit table layout' },
    { id: 'grant', notes: 'Grant editor permissions' },
    { id: 'impersonate', title: 'Preview as a student' },
    { id: 'revoke', source: { evidence: [{ note: 'Changing their role invalidates the old draft.' }] } },
    { id: 'new-owner', title: 'Transfer ownership' },
    { id: 'elevated', notes: 'Promote a member to administrator' },
    { id: 'removed', title: 'Revoking their permissions' },
    { id: 'capabilities', notes: 'Editorial permission, editor permissions, user roles' },
    { id: 'static', title: 'Preview images and user roles' }
  ] });
  const result = r.command(0, 'scan');
  assert.deepEqual(result.candidates, ['cursor', 'show']);
  assert.deepEqual(result.roleChanges, ['grant', 'impersonate', 'revoke', 'new-owner', 'elevated', 'removed']);
  assert.equal(result.counts.roleChanges, 6);
  assert.equal(r.check(0, 7).counts.planned, 1);
  assert.equal(r.check(0).counts.traces, 1);
});

test('role suggestions distinguish a change of access from an interface or a static capability', () => {
  const r = run();
  const yes = ["Change a user's role", 'Revoke a member’s permissions', 'Permissions were revoked',
    'Role changing', 'Switch between roles', 'Impersonate a student', 'Previewing as a learner',
    'View as the teacher', 'Remove from admin', 'Switch from editor to viewer', 'Demote to viewer',
    'Grant edit access', 'Transfer of ownership', 'Ownership transfer', 'Invite a member as an editor',
    'Reassign role', 'Make user an admin', 'Downgrade to viewer', 'Grant a learner editor permissions',
    'Join as player and switch back', 'Demote the last operator during countdown', 'Withdraw access while a reply is pending',
    'Withdrew navigation permission', 'Preview the participant view', 'Revoke group access', 'Remove purchased access',
    'Assign editorial permission', 'Share with a person or group as viewer, editor or owner', 'Grant extra access',
    'Adjusting their access', 'Lose access', 'Losing rights', 'Role has been revoked', 'Permissions can be updated',
    'Switch from an editor to a viewer', 'Switch to an admin', 'Inviting a learner as an editor',
    'A member lost access', 'A teacher gains editing rights', 'Promote the last facilitator', 'Change another user’s role',
    'Grant admin  ', 'Grant editor authority', 'Grant moderator to the host', 'Revoke the users’ access',
    'Demote from admin', 'Downgraded from editor', 'Switch from the editor to a viewer'];
  const no = ['Update the editor toolbar', 'Add an editor block', 'Edit admin settings', 'Update role filter',
    'Switch to the editor', 'Remove the owner badge', 'Change the viewer zoom', 'With edit permission',
    'Grant permissions to send notifications', 'Revoke permissions for camera', 'Requires edit access',
    'Switch to viewer mode', 'Grant\nadmin permission', 'Make the user wait', 'Make a learner confirm before deleting',
    'Make the editor visible', 'Grant a user a refund', 'Grant the learner a certificate', "Upgrade a user's plan",
    "Promote a member's post", 'Make the viewer’s window wider', 'Grant access to the camera',
    'Revoke access to notifications', 'Update role dropdown', 'Update role menu', 'Switch to editor tab',
    'Switch to editor view', 'Check independent access grants', 'Grant device access', 'Grant access to the clipboard',
    'Switch to the viewer', 'Update the role selector', 'Hide a role assignment badge', 'Change screen reader settings',
    'Grant editor toolbar', 'Grant the owner a refund', 'Grant a member a certificate',
    'Camera permission was revoked', 'Device permissions were revoked', 'Location access lost',
    'Switch to the editor to edit a block', 'Switch from the editor to settings', 'Upgrade the users’ plan'];
  r.pin('parity-ledger.json', { rows: [
    ...[...yes, ...no].map((title, i) => ({ id: 'row-' + i, title })),
    { id: 'split', title: 'Draft update', notes: 'Editor saves automatically.' },
    { id: 'ref', check: { ref: 'lesson-edit' }, screen: 'editor' },
    { id: 'split-grant', title: 'Grant', notes: 'Admin settings are hidden.' },
  ] });
  assert.deepEqual(r.command(0, 'scan').roleChanges, yes.map((_, i) => 'row-' + i));
  const result = yoink(['journeys', 'scan', '--run', r.dir]);
  assert.equal(result.code, 0);
  assert.ok(result.stdout.startsWith('0 candidates\n\nPossible changes of role (' + yes.length + ')\nrow-0\n'));
  assert.match(result.stdout, /row-11\nSee --json for all leads/);
  assert.doesNotMatch(result.stdout, /row-12/);
});

test('shared scan, distinct sessions, independent role denial, equivalent density at two display scales', () => {
  const r = run();
  assert.deepEqual(r.command(0, 'scan').candidates, ['cursor', 'show']);
  assert.equal(r.check(0, 7).counts.planned, 1);
  assert.equal(r.check(0).counts.traces, 1);
  r.manifest.shared.pop();
  assert.match(r.check(1).issues.join(), /unreviewed shared/);
});

test('stale source, skipped observer, copied frame, scrambled order, reload and wrong object cannot certify a journey', () => {
  const r = run();
  r.events[1].session = r.events[0].session;
  r.events[3].ms = 0;
  r.events[4].object = 'other';
  r.events[7].file = r.events[5].file;
  r.events[7].sha256 = r.events[5].sha256;
  r.events[7].access = true;
  fs.appendFileSync(path.join(r.dir, r.plan.source.file), 'x');
  const issues = r.check(1).issues.join();
  for (const expected of ['stale', 'independent', 'reuses', 'ordered', 'refusal', 'reconnect']) assert.ok(issues.includes(expected), issues);
  r.events[3].ms = 3;
  r.events[3].reloaded = true;
  assert.match(r.check(1).issues.join(), /without reload/);
  r.events.pop();
  assert.match(r.check(1).issues.join(), /missing ordered events/);
});

test('blocked sources stay explicit, path escapes fail and a larger clone with the same aspect ratio fails', () => {
  const r = run();
  r.plan.blocked = 'No enterprise seat available';
  r.plan.source.file = '../outside';
  r.screen.candidate.dpr = 2;
  r.screen.candidate.pitch = 43;
  r.measure(r.screen.candidate);
  const issues = r.check(1).issues.join();
  for (const expected of ['unsafe','substitute','DPR','pitch differs']) assert.ok(issues.includes(expected), issues);
  r.screen.candidate.rows = 1;
  assert.match(r.check(1).issues.join(), /bind the measurement/);
});

test('equal pitch cannot hide a different moment, obstructed line or shifted object', () => {
  const r = run();
  r.measure(r.screen.source, { origin: 'rectified' });
  assert.match(r.check(1, 7).issues.join(), /original viewport/);
  r.measure(r.screen.source);
  r.measure(r.screen.candidate, { state: { ...r.screen.state, focus: 'idle' }, landmark: [10,28,106,60],
    clip: [4,33,80,60], overlays: [[60,50,100,74]] });
  const issues = r.check(1).issues.join();
  for (const part of ['focus', 'landmark moved', 'clipping region', 'obscures']) assert.ok(issues.includes(part), issues);
  r.measure(r.screen.candidate, { overlays: [[72,20,110,55]] });
  r.check(0);
});

test('a development frame or the previous executable cannot speak for an installed release', () => {
  const r = run();
  r.manifest.target = { ...r.manifest.target, channel: 'development' };
  assert.match(r.check(1).issues.join(), /launch channel/);
  r.manifest.target = { channel: 'installed', binary: 'b'.repeat(64) };
  assert.match(r.check(1).issues.join(), /this build/);
  r.manifest.target.binary = 'a'.repeat(64);
  r.measure(r.screen.candidate, { launch: r.screen.source.measure });
  assert.match(r.check(1).issues.join(), /launch channel/);
});
