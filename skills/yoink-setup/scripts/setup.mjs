import { accessSync, constants, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { delimiter, isAbsolute, join } from 'node:path';
import { parseArgs } from 'node:util';

const crafts = {
  writing: [[], 'Two edited passages with their original briefs.'],
  design: [['ffmpeg'], 'Two aligned PNGs for color, or a second aspect ratio for layout.'],
  code: [[], 'One input and its expected result, plus a boundary case.'],
  object: [[], 'Two views with a scale in the same plane as the feature.'],
  workflow: [[], 'One ordinary handoff and the nearest exception, redacted.'],
  distill: [[], 'An actual correction and a new brief for the next builder.'],
  test: [[], 'Two comparable exports and a private answer key.'],
  sound: [['ffmpeg', 'ffprobe'], 'Use a short local 16-bit PCM WAV for direct measurement.'],
  motion: [['ffmpeg', 'ffprobe'], 'Use time-stamped positions from a screen recording.'],
  ui: [['chrome'], 'Pair a recording with screenshots of the same state at two widths.']
};

function locate(name) {
  const paths = (process.env.PATH || '').split(delimiter).filter(isAbsolute);
  const chrome = [
    'google-chrome',
    'google-chrome-stable',
    'chromium',
    'chromium-browser',
    'microsoft-edge',
    'chrome'
  ];
  const bins = paths.flatMap((dir) =>
    (name === 'chrome' ? chrome : [name]).map((bin) =>
      join(dir, bin + (process.platform === 'win32' ? '.exe' : ''))
    )
  );
  if (name === 'chrome') {
    if (process.env.CHROME_PATH && isAbsolute(process.env.CHROME_PATH)) bins.push(process.env.CHROME_PATH);
    bins.push(
      ...['Google Chrome', 'Chromium', 'Google Chrome Canary', 'Microsoft Edge', 'Brave Browser'].map(
        (app) => '/Applications/' + app + '.app/Contents/MacOS/' + app
      )
    );
    for (const base of [
      process.env.ProgramFiles,
      process.env['ProgramFiles(x86)'],
      process.env.LOCALAPPDATA
    ]) {
      if (base) bins.push(join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'));
    }
  }
  return bins.some((file) => {
    try {
      accessSync(file, constants.X_OK);
      return !lstatSync(file).isDirectory();
    } catch {
      return false;
    }
  });
}

function prepare(folder) {
  const ignore = join(folder, '.gitignore');
  try {
    mkdirSync(folder, { mode: 0o700 });
    writeFileSync(ignore, '*\n', { flag: 'wx', mode: 0o600 });
    return 'created';
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const dir = lstatSync(folder);
    if (
      dir.isDirectory() &&
      (process.platform === 'win32' || !(dir.mode & 0o077)) &&
      lstatSync(ignore).isFile() &&
      readFileSync(ignore, 'utf8') === '*\n'
    )
      return 'existing';
    throw new Error('Choose a fresh directory inside a trusted local folder.', { cause: error });
  }
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      input: { type: 'string', multiple: true },
      workspace: { type: 'string' },
      json: { type: 'boolean' }
    }
  });
  const [craft] = positionals;
  if (!craft && !values.input && !values.workspace) {
    const sibling = new URL('../../yoink/scripts/flick.mjs', import.meta.url);
    try {
      accessSync(sibling, constants.R_OK);
    } catch {
      throw new Error(
        'Install the yoink skill beside yoink-setup for the drawer example, or name a craft to check first.'
      );
    }
    const { study, explain } = await import(sibling.href);
    const result = study();
    const { rule, training, misses, baselineMisses, total } = result;
    if (values.json)
      console.log(
        JSON.stringify({ craft: 'example', rule, measured: training.length, misses, baselineMisses, total })
      );
    else console.log(explain(result));
    if (misses || !baselineMisses) process.exitCode = 1;
    return;
  }
  if (positionals.length !== 1 || !Object.hasOwn(crafts, craft)) {
    throw new Error(
      'Choose one of ' +
        Object.keys(crafts).join(', ') +
        '. Optional flags are --input FILE, --workspace NEW_DIR, --json.'
    );
  }
  const files = values.input ?? [];
  for (const file of files) {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(file) || !lstatSync(file).isFile())
      throw new Error('Use local regular files.');
    accessSync(file, constants.R_OK);
  }
  const [optional, fallback] = crafts[craft];
  const tools = optional.map((name) => ({ name, found: locate(name) }));
  const workspace = values.workspace === undefined ? 'unchanged' : prepare(values.workspace);
  if (values.json) console.log(JSON.stringify({ craft, files: files.length, workspace, tools, fallback }));
  else {
    console.log('Local files readable:', files.length, '· workspace', workspace);
    for (const { name, found } of tools)
      console.log(name, found ? 'found (unverified)' : 'optional, not found');
    console.log('Useful evidence:', fallback);
    console.log('No connection or installation attempted. Verify the actual action before promising it.');
  }
}

main().catch((error) => {
  console.error(
    error.code ? 'Check file access and use a new directory with an existing parent.' : error.message
  );
  process.exitCode = 2;
});
