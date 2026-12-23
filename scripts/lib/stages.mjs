// The pipeline as data. This table is the only place a stage's number, id, name, reference file
// or required outputs is written down. Everything else looks a stage up here, so adding or
// reordering a stage is an edit to this table and its reference file.
//
// outputs: paths relative to the run folder. `any` means at least one must exist.

export const STAGES = [
  {
    n: 0, id: 'intake', name: 'Intake',
    reference: 'references/stage-0-intake.md',
    outputs: ['target.yaml', 'instruments.json'],
  },
  {
    n: 1, id: 'team', name: "The team's own words",
    reference: 'references/stage-1-team.md',
    outputs: ['team.md', 'claims.json'],
  },
  {
    n: 2, id: 'voice', name: 'Voice of users',
    reference: 'references/stage-2-voice.md',
    outputs: ['voice/voice.json', 'voice/loved.md', 'voice/complaints.md'],
  },
  {
    n: 3, id: 'taste', name: 'Taste, measured',
    reference: 'references/stage-3-taste.md',
    outputs: [
      'taste/measure/digest.json', 'taste/tokens.json', 'taste/rules.md', 'taste/canvas/index.html',
      'taste/summary.md', 'taste/contact-sheet.png',
    ],
  },
  {
    n: 4, id: 'intent', name: 'Human intent and slop',
    reference: 'references/stage-4-intent.md',
    outputs: ['intent/slop-candidates.json', 'intent/intent-map.json', 'intent/soul.md'],
  },
  {
    n: 5, id: 'build', name: 'How it is built',
    reference: 'references/stage-5-build.md',
    outputs: ['build.md', 'api/endpoints.json'],
  },
  {
    n: 6, id: 'capture', name: 'Capture every screen and state',
    reference: 'references/stage-6-capture.md',
    outputs: ['screens/inventory.json', 'screens/manifest.json', 'screens/flows.md'],
  },
  {
    n: 7, id: 'spec', name: 'Clone spec, build plan and idealization plan',
    reference: 'references/stage-7-spec.md',
    outputs: ['parity-ledger.json', 'parity-ledger.md', 'plan.md', 'seams.md', 'idealize.json', 'idealize.md'],
  },
  {
    n: 8, id: 'parity', name: 'Parity and rubric',
    reference: 'references/stage-8-parity.md',
    outputs: ['parity/score.json', 'rubric/scores.json', 'rubric/report.md'],
  },
  {
    n: 9, id: 'ours', name: 'Make it ours',
    reference: 'references/stage-9-ours.md',
    optional: true,
    outputs: [],
  },
];

export function stage(idOrNumber) {
  const found = STAGES.find((s) => s.id === idOrNumber || s.n === Number(idOrNumber));
  if (!found) throw new Error(`unknown stage: ${idOrNumber}`);
  return found;
}

export function stageNumber(id) {
  return stage(id).n;
}

export function reportPath(idOrNumber) {
  return `reports/stage-${stage(idOrNumber).n}.md`;
}
