import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { delay, findChrome, launchChrome, openPage } from '../skills/yoink-ui/scripts/lib/cdp.mjs';
import { model } from '../assets/notes/model.mjs';
import { levelMatch } from '../assets/notes/compare.mjs';
import { sandbox } from './run.mjs';

const local = new URL('../index.html', import.meta.url).href;
const target = process.env.YOINK_DEMO_URL || local;
async function session(t, extra = [], hash = '#sound') {
  const browser = await launchChrome({
    args: [...(target === local ? ['--allow-file-access-from-files'] : []), ...extra]
  });
  t.after(() => browser.close());
  const p = await openPage(browser, { width: 1280, height: 800 });
  const errors = [],
    requests = [];
  p.on('Runtime.exceptionThrown', (e) => errors.push(e.exceptionDetails.exception?.description));
  await p.send('Network.enable');
  p.on('Network.requestWillBeSent', (e) => requests.push([e.request.method, e.request.url]));
  const start = new URL(target);
  start.hash = hash;
  await p.goto(start.href);
  const run = (str) => p.evaluate(str, { awaitPromise: true });
  async function until(test) {
    for (let i = 0; i < 100; i++) {
      if (await run(test)) return;
      await delay(60);
    }
    const state = await run(
      '[location.hash,scrollY,document.querySelector("header [aria-current]")?.textContent,document.querySelector(".notice")?.textContent]'
    );
    assert.fail('Timed out waiting for ' + test + ' at ' + JSON.stringify({ state, errors }));
  }
  const click = (selector) => run('document.querySelector(' + JSON.stringify(selector) + ').click()');
  await until(
    'document.querySelector(".instrument").dataset.renderer && !document.querySelector("#hear-source").disabled'
  );
  await run(`
    window.notes = [];
    const nativeStart = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function(...args) {
      const x = this.buffer.getChannelData(0);
      const mark = x.slice(0,8000).reduce((s,v,i)=>s+v*(i%31),0);
      window.notes.push([x.length,mark]);
      return nativeStart.apply(this,args);
    };
    true`);
  const tap = async (selector, u) => {
    const r = await run(`document.querySelector('${selector}').getBoundingClientRect().toJSON()`);
    for (const type of ['mousePressed', 'mouseReleased'])
      await p.send('Input.dispatchMouseEvent', {
        type,
        x: r.x + u * r.width,
        y: r.y + r.height / 2,
        button: 'left',
        clickCount: 1
      });
  };
  return { browser, p, errors, requests, run, until, click, tap };
}

async function checkPrompt(run, zip, folder) {
  const prompts = await run(`[...document.querySelectorAll('.handoff:not([hidden])')]
    .map(button => document.querySelector(button.dataset.copy).textContent)`);
  assert.equal(prompts.length, 1);
  assert.ok(prompts[0].includes(folder));
  const files = prompts[0].match(/[\w-]+\.(?:md|mjs|json|html)\b/g);
  assert.ok(files.includes('SKILL.md'));
  for (const file of files) assert.ok(zip.includes(folder + '/' + file), 'Missing ' + file);
}

test('blind comparison aligns RMS without boosting either recording', () => {
  const a = Float32Array.of(0.98, 0, -0.8, 0.6),
    b = Float32Array.of(0.35, 0.01, -0.14, -0.29);
  const [left, right] = levelMatch(a, b);
  const power = (s) => s.reduce((sum, n) => sum + n * n, 0);
  assert.ok(Math.abs(power(left) - power(right)) < 1e-7);
  assert.deepEqual(right, b);
  assert.throws(() => levelMatch(a, Float32Array.of(0)));
});

test(
  'eleven distinct pitches, interrupted demo, real touch, two blinded pairs and portable export',
  { skip: !findChrome() },
  async (t) => {
    const { cwd, file, put } = sandbox(t);
    const { browser, p, run, click, until, errors, requests } = await session(t);
    // The centers must stay distinct even on the narrow end of the keyboard.
    const misplaced = `[...document.querySelectorAll('.glass-key')].filter(key => {
      const r = key.getBoundingClientRect();
      return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) !== key;
    }).map(key => key.dataset.key)`;
    const locate = async (i) => {
      const [x, y] = model.keys[i].face[8].map((n, k) => (n + model.keys[i].face[25][k]) / 2);
      const r = await run('document.querySelector(".instrument").getBoundingClientRect().toJSON()');
      return { x: r.x + x * r.width, y: r.y + y * r.height };
    };
    const mouse = (type, location) =>
      p.send('Input.dispatchMouseEvent', {
        type,
        ...location,
        button: 'left',
        clickCount: 1,
        buttons: type === 'mouseReleased' ? 0 : 1
      });
    for (let i = 0; i < 11; i++) {
      const location = await locate(i);
      await mouse('mousePressed', location);
      await mouse('mouseReleased', location);
    }
    assert.deepEqual(await run('[notes.length, new Set(notes.map(n=>n[1])).size]'), [11, 11]);
    assert.equal(await run('document.querySelector("video").hidden'), true);
    await click('.tour');
    assert.equal(await run('document.querySelector(".tour").getAttribute("aria-pressed")'), 'true');
    await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 's', code: 'KeyS' });
    await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 's', code: 'KeyS' });
    assert.equal(await run('document.querySelector(".tour").getAttribute("aria-pressed")'), 'false');

    const expected = await run('notes.slice(0,11).map(n=>n[1])');
    await p.setViewport({ width: 320, height: 568, mobile: true });
    await delay(100);
    await run('notes.length=0');
    for (let key = 0; key < 11; key++) {
      const center = await locate(key);
      for (const dx of [-10, 10]) {
        const pos = { x: center.x + dx, y: center.y - 10 };
        await p.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pos] });
        await p.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      }
    }
    assert.deepEqual(
      await run('notes.map(n=>n[1])'),
      expected.flatMap((value) => [value, value])
    );
    await p.setViewport({ width: 390, height: 844, mobile: true });
    await delay(100);
    assert.deepEqual(await run(misplaced), []);
    await run('notes.length=0');
    for (const [type, key] of [
      ['touchStart', 1],
      ['touchMove', 8],
      ['touchEnd', null]
    ]) {
      await p.send('Input.dispatchTouchEvent', { type, touchPoints: key == null ? [] : [await locate(key)] });
    }
    await delay(100);
    assert.equal(await run('notes.length'), 8);
    await click('#listen-test');
    for (let i = 1; i <= 2; i++) {
      await until('document.querySelector("#test-round").textContent.startsWith("0' + i + '")');
      assert.equal(await run('document.querySelector("#pick-b").disabled'), true);
      await click('#ear-a');
      await click('#ear-b');
      await click('#pick-b');
      assert.equal(await run('document.querySelector("#reveal").hidden'), false);
      await click('#next-test');
    }
    assert.equal(await run('document.querySelector("#ear").open'), false);
    assert.equal(await run('notes.length'), 12);

    const waitForDownload = await downloads(browser, cwd);
    const root = (await p.send('DOM.getDocument')).root.nodeId;
    const { nodeId } = await p.send('DOM.querySelector', { nodeId: root, selector: '#audio-file' });
    const upload = (path) => p.send('DOM.setFileInputFiles', { nodeId, files: [path] });
    put('invalid.wav', 'garbage');
    await upload(file('invalid.wav'));
    await until('document.querySelector(".notice").textContent.includes("browser can play")');
    await upload(fileURLToPath(new URL('../assets/notes/check.wav', import.meta.url)));
    await until('document.querySelector("#choose-sound").textContent.includes("Reset")');
    await click('#save-sound');
    const out = file('yoink-instrument.zip');
    const zip = await waitForDownload(out);
    await checkPrompt(run, zip, 'yoink-instrument');
    assert.ok(zip.includes('yoink-instrument/SKILL.md'));
    assert.ok(zip.includes('yoink-instrument/LICENSE'));
    assert.ok(zip.includes('yoink-instrument/instrument.html'));
    assert.ok(zip.includes('4484.77'));
    assert.ok(!zip.includes('check.wav'));
    assert.equal(
      requests.some(([method]) => method !== 'GET'),
      false
    );
    await click('#choose-sound');
    assert.ok(await run('document.querySelector("#handoff").hidden'));
    assert.ok(await run('document.querySelector("#choose-sound").textContent.includes("Try yours")'));
    assert.deepEqual(errors, []);
    if (process.platform === 'win32') return;
    const { spawnSync } = await import('node:child_process');
    const { pathToFileURL } = await import('node:url');
    assert.equal(spawnSync('unzip', ['-q', 'yoink-instrument.zip'], { cwd }).status, 0);
    await p.send('Network.emulateNetworkConditions', {
      offline: true,
      latency: 0,
      downloadThroughput: 0,
      uploadThroughput: 0
    });
    await p.goto(pathToFileURL(file('yoink-instrument/instrument.html')).href);
    await until('document.querySelectorAll(".glass-key").length===11');
    assert.deepEqual(await run(misplaced), []);
    assert.equal(await run('document.querySelector("#save").disabled'), true);
    await click('[data-key="6"]');
    await delay(220);
    await click('[data-key="8"]');
    await click('#save');
    const melody = await waitForDownload(file('melody.wav'));
    const { readWave } = await import('../skills/yoink-sound/scripts/wave.mjs');
    const take = readWave(melody);
    assert.ok(take.frames > 32000 * 3.1);
    assert.equal(take.channels, 1);
    await click('#clear');
    assert.equal(await run('document.querySelector("#save").disabled'), true);
    assert.deepEqual(errors, []);
  }
);

test('no WebGL and reduced motion still allow the keys to play', { skip: !findChrome() }, async (t) => {
  const { p, run, click, until, errors } = await session(t, [
    '--disable-webgl',
    '--force-prefers-reduced-motion'
  ]);
  assert.equal(await run('document.querySelector(".instrument").dataset.renderer'), '2d');
  assert.equal(await run('document.querySelector("video").hidden'), true);
  await click('[data-key="7"]');
  await until('notes.length === 1');
  assert.deepEqual(errors, []);
  await p.close();
});

async function upload(p, selector, path) {
  const root = (await p.send('DOM.getDocument')).root.nodeId;
  const { nodeId } = await p.send('DOM.querySelector', { nodeId: root, selector });
  await p.send('DOM.setFileInputFiles', { nodeId, files: [path] });
}

async function downloads(browser, folder) {
  const paths = new Map(),
    finished = new Map();
  browser.on('Browser.downloadWillBegin', ({ guid, suggestedFilename }) =>
    paths.set(guid, join(folder, suggestedFilename))
  );
  browser.on('Browser.downloadProgress', ({ guid, state }) => {
    if (state !== 'inProgress') finished.set(paths.get(guid), state);
  });
  await browser.send('Browser.setDownloadBehavior', {
    behavior: 'allow',
    downloadPath: folder,
    eventsEnabled: true
  });
  return async (path) => {
    for (let i = 0; i < 160 && !finished.has(path); i++) await delay(75);
    assert.equal(finished.get(path), 'completed', path);
    return readFileSync(path);
  };
}

test(
  'interrupt and transfer a motion, then replay the downloaded skill in isolation',
  { skip: !findChrome() },
  async (t) => {
    const { cwd, file, put } = sandbox(t);
    const { browser, p, run, click, until, errors } = await session(t, ['--enable-unsafe-swiftshader']);
    const waitForDownload = await downloads(browser, cwd);
    await click('[data-choose=motion]');
    await until(
      'document.querySelector(".motion-panel .caption").textContent.includes("0.28") && !document.querySelector("#kinetic .tour").closest("[inert]")'
    );
    await click('[data-topic=motion] .tour');
    assert.equal(await run('document.querySelector("#kinetic .tour").ariaPressed'), 'true');
    await click('[data-topic=motion] .tour');
    assert.equal(await run('document.querySelector("#kinetic .tour").ariaPressed'), 'false');
    assert.equal(await run('document.querySelector("#carry").getAttribute("aria-checked")'), 'true');
    await click('#carry');
    assert.ok(await run('document.querySelector(".motion-panel .caption").textContent.includes("75.47")'));
    await click('#explain-motion');
    assert.ok(await run('document.querySelector("#spring-detail").open'));
    await p.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'Escape',
      code: 'Escape',
      windowsVirtualKeyCode: 27
    });
    await until('!document.querySelector("#spring-detail").open');
    await click('#learn-motion');
    await until('!document.querySelector("#clip-start").disabled');
    put('bad.json', '{"samples":[]}');
    await upload(p, '#motion-file', file('bad.json'));
    await until(
      '!document.querySelector("#open-clip").disabled && !!document.querySelector("#clip-result").textContent'
    );
    assert.equal(await run('document.querySelector("#clip-dialog").open'), true);
    await upload(p, '#motion-file', fileURLToPath(new URL('../assets/movement/bead.mp4', import.meta.url)));
    await until('!document.querySelector("#clip-start").disabled');
    const center = await run('document.querySelector("#clip-start canvas").getBoundingClientRect().toJSON()');
    for (const type of ['mousePressed', 'mouseReleased'])
      await p.send('Input.dispatchMouseEvent', {
        type,
        x: center.left + (center.width * 84) / 640,
        y: center.top + center.height / 2,
        button: 'left',
        clickCount: 1
      });
    await until('document.querySelector("#learn-motion").textContent.includes("Reset")');
    await click('#save-motion');
    const zip = await waitForDownload(file('yoink-spring.zip'));
    await checkPrompt(run, zip, 'yoink-spring');
    assert.ok(zip.includes('yoink-spring/scripts/spring.mjs'));
    assert.ok(!zip.includes('bead.mp4'));
    if (process.platform !== 'win32') {
      const { spawnSync } = await import('node:child_process');
      assert.equal(spawnSync('unzip', ['-q', 'yoink-spring.zip'], { cwd }).status, 0);
      const output = spawnSync(process.execPath, ['yoink-spring/motion.mjs'], { cwd, encoding: 'utf8' });
      assert.equal(output.status, 0, output.stderr);
      assert.match(output.stdout, /carried.*velocity/);
    }
    await click('#learn-motion');
    assert.equal(await run('document.querySelector("#learn-motion").textContent.trim()'), 'Try yours');
    assert.ok(await run('document.querySelector("#spring-prompt").hidden'));
    assert.deepEqual(errors, []);
  }
);

test(
  'compare an unseen shot, fit a local pair, export and reproduce the table offline',
  { skip: !findChrome() },
  async (t) => {
    const { cwd, file, put } = sandbox(t);
    const { browser, p, run, click, tap, until, errors, requests } = await session(t, [
      '--enable-unsafe-swiftshader'
    ]);
    const waitForDownload = await downloads(browser, cwd);
    // A late resource can resize the previous room on the same frame as a new link.
    await run(
      'window.dispatchEvent(new Event("resize"));document.querySelector("[data-choose=color]").click()'
    );
    await until('!document.querySelector("#plate canvas").hidden');
    assert.ok(await run('Math.abs(document.querySelector("#color").getBoundingClientRect().top)<1'));
    await until('document.querySelector("#swim").ariaLabel.includes("Pause")');
    await click('#swim');
    await click('#view-pair');
    await until('document.querySelector("#view-pair").ariaPressed==="true"');
    const drag = async (fraction) => {
      await tap('#split', fraction);
      return run('Number(document.querySelector("#split").value)');
    };
    assert.ok((await drag(0.85)) > 81);
    assert.ok((await drag(0.15)) < 19);
    await click('#view-fish');
    await click('#explain-grade');
    await click('#cube-file');
    const table = await waitForDownload(file('yoink.cube'));
    assert.ok(table.includes('LUT_3D_SIZE 33'));
    await click('#grade-detail .dismiss');
    await click('#learn-grade');
    put('bad.png', 'bad data');
    await upload(p, '#pick-before', file('bad.png'));
    await until('document.querySelector("#pair-notice").textContent.includes("could not be read")');
    const before = fileURLToPath(new URL('../assets/color/before.png', import.meta.url));
    await upload(p, '#pick-before', before);
    await upload(p, '#pick-after', before);
    await until('!document.querySelector("#fit-pair").disabled');
    await click('#fit-pair');
    await until('document.querySelector("#learn-grade").textContent.includes("Reset")');
    await click('#save-grade');
    const zip = await waitForDownload(file('yoink-look.zip'));
    await checkPrompt(run, zip, 'yoink-look');
    assert.ok(zip.includes('yoink-look/SKILL.md') && zip.includes('yoink-look/look.cube'));
    assert.ok(!zip.includes('before.png'));
    if (process.platform !== 'win32') {
      const { spawnSync } = await import('node:child_process');
      assert.equal(spawnSync('unzip', ['-q', 'yoink-look.zip'], { cwd }).status, 0);
      const command = readFileSync(file('yoink-look/SKILL.md'), 'utf8').match(
        /node --input-type=module -e "([^"]+)"/
      )[1];
      const output = spawnSync(process.execPath, ['--input-type=module', '-e', command], {
        cwd: file('yoink-look')
      });
      assert.equal(output.status, 0, String(output.stderr));
      const rebuilt = readFileSync(file('yoink-look/edit.cube'));
      assert.ok(rebuilt.equals(readFileSync(file('yoink-look/look.cube'))));
      assert.ok(!rebuilt.equals(table));
      assert.equal(JSON.parse(readFileSync(file('yoink-look/mix.json'), 'utf8')).report.mean, 0);
    }
    await click('#learn-grade');
    assert.equal(await run('document.querySelector("#learn-grade").textContent.trim()'), 'Try yours');
    assert.ok(await run('document.querySelector("#look-prompt").hidden'));
    assert.ok(!requests.some(([method]) => method !== 'GET'));
    assert.deepEqual(errors, []);
  }
);

test(
  'mix user inputs, then play all five letters from the downloaded page with networking offline',
  { skip: !findChrome() },
  async (t) => {
    const { cwd, file, put } = sandbox(t);
    const { browser, p, click, until, run, errors } = await session(t, [
      '--disable-webgl',
      '--force-prefers-reduced-motion'
    ]);
    const { pathToFileURL } = await import('node:url');
    const { at } = await import('../skills/yoink-motion/scripts/spring.mjs');
    const spring = { response: 0.43, dampingRatio: 0.75 },
      launch = { x: 20, target: 160, velocity: 50 };
    const reference = {
      ...launch,
      samples: Array.from({ length: 64 }, (_, i) => ({ ms: i * 15, x: at(spring, launch, i * 0.015).x }))
    };
    put('new.json', JSON.stringify(reference));
    const waitForDownload = await downloads(browser, cwd);
    await upload(p, '#audio-file', fileURLToPath(new URL('../assets/notes/check.wav', import.meta.url)));
    await until('document.querySelector("#choose-sound").textContent.includes("Reset")');
    await click('[data-choose=motion]');
    await until('!!document.querySelector("#learn-motion").onclick');
    await click('#learn-motion');
    await until('!document.querySelector("#open-clip").disabled');
    await upload(p, '#motion-file', file('new.json'));
    await until('document.querySelector("#learn-motion").textContent.includes("Reset")');
    // A late resource can resize the previous room on the same frame as a new link.
    await run(
      'window.dispatchEvent(new Event("resize"));document.querySelector("[data-choose=color]").click()'
    );
    await until('!document.querySelector("#plate canvas").hidden');
    assert.ok(await run('Math.abs(document.querySelector("#color").getBoundingClientRect().top)<1'));
    await click('#learn-grade');
    for (const side of ['before', 'after'])
      await upload(p, '#pick-' + side, fileURLToPath(new URL('../assets/color/after.png', import.meta.url)));
    await until('!document.querySelector("#fit-pair").disabled');
    await click('#fit-pair');
    await until('document.querySelector("#learn-grade").textContent.includes("Reset")');
    await run('document.querySelector(".letters").scrollIntoView({behavior:"instant"})');
    await until('document.querySelector(".letters.ready")!==null');
    await click('#save-mark');
    const html = (await waitForDownload(file('play-yoink.html'))).toString();
    assert.doesNotMatch(html, /before\.png|new\.json|check\.wav|<script src=|swim\.mp4/);
    const settings = JSON.parse(
      Buffer.from(html.match(/JSON.parse\(atob\('([^']+)'\)/)[1], 'base64').toString()
    );
    assert.ok(Math.abs(settings.spring.response - spring.response) < 0.0001);
    assert.ok(settings.tone.modes.some((mode) => Math.abs(mode.hz - 4484.77) < 0.1));
    assert.deepEqual(
      settings.channels.map((c) => c.curve),
      [
        [0, 1],
        [0, 1],
        [0, 1]
      ]
    );
    await p.close();
    const offline = await openPage(browser, { width: 390, height: 844, mobile: true });
    const requests = [];
    await offline.send('Network.enable');
    await offline.send('Network.emulateNetworkConditions', {
      offline: true,
      latency: 0,
      downloadThroughput: 0,
      uploadThroughput: 0
    });
    offline.on('Network.requestWillBeSent', (e) => {
      if (e.request.url.startsWith('http')) requests.push(e.request.url);
    });
    offline.on('Runtime.exceptionThrown', (e) =>
      errors.push(e.exceptionDetails.exception?.description?.slice(0, 124))
    );
    await offline.goto(pathToFileURL(file('play-yoink.html')).href);
    await offline.evaluate(`
    window.phrases=[];
    const playBuffer=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args) {
      const sound=this.buffer.getChannelData(0);
      window.phrases.push(sound.slice(0,5000).reduce((s,v,i)=>s+(i%10)*v,0));
      return playBuffer.apply(this,args);
    };
    true`);
    for (
      let i = 0;
      i < 100 &&
      !(await offline.evaluate(
        'document.querySelector("canvas").getContext("2d").getImageData(10,10,1,1).data[3]'
      ));
      i++
    )
      await delay(40);
    for (let i = 0; i < 5; i++) {
      const r = await offline.evaluate(
        'document.querySelectorAll("main button")[' + i + '].getBoundingClientRect().toJSON()'
      );
      assert.ok(r.width >= 44 && r.height >= 44);
      const point = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      for (const type of ['touchStart', 'touchEnd'])
        await offline.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: type === 'touchEnd' ? [] : [point]
        });
    }
    assert.deepEqual(await offline.evaluate('[phrases.length,new Set(phrases).size]'), [5, 5]);
    await offline.setViewport({ width: 1280, height: 800 });
    await delay(100);
    assert.equal(await offline.evaluate('document.querySelector("canvas").width'), 2360);
    for (const key of 'yoink') {
      const code = 'Key' + key.toUpperCase();
      for (const type of ['keyDown', 'keyUp'])
        await offline.send('Input.dispatchKeyEvent', { type, key, code });
    }
    assert.equal(await offline.evaluate('phrases.length'), 10);
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
  }
);

test(
  'the film follows the scroll both ways, releases to real keys and never gates installation',
  { skip: !findChrome() },
  async (t) => {
    const { run, until, click, tap, errors } = await session(t, [], '');
    const studio = 'document.querySelector(".theater")';
    const movie = 'document.querySelector("#film")';
    assert.equal(await run(studio + '.inert'), true);
    await click('header [data-install]');
    assert.ok(await run('document.querySelector("#setup").open'));
    const copyPosition = () =>
      run(`[...document.querySelectorAll('#setup [data-copy]')]
      .filter(button => getComputedStyle(button).visibility === 'visible')
      .map(button => [button.dataset.copy, button.getBoundingClientRect().y])`);
    const [[agent, y]] = await copyPosition();
    assert.equal(agent, '#setup-prompt');
    await click('#setup input[value=terminal]');
    assert.deepEqual(await copyPosition(), [['#command', y]]);
    assert.equal(
      await run('document.querySelector("#command").textContent'),
      "npx skills add CruecialCode/yoink-skills --skill '*'"
    );
    await click('#setup .dismiss');
    const scrub = (pos) =>
      run(
        `window.scrollTo({top:Math.round(document.querySelector('#sound').offsetTop*${pos}),behavior:'instant'});true`
      );
    assert.equal(await run('document.querySelector("#watch,#film[controls],#film[autoplay]")'), null);
    await run('document.fonts.ready.then(() => true)');
    const controls = () =>
      run(`[...document.querySelectorAll('.scene button')].map(button => {
        const r = button.getBoundingClientRect();
        return [r.x + r.width / 2, r.y + r.height / 2];
      })`);
    const positions = await controls();
    await scrub(0.15);
    await until('!document.querySelector(".ask-note").inert');
    await tap('#sample-original', 0.5);
    await until('notes.length===1');
    await until('!document.querySelector(".ask-note").getAnimations().length');
    assert.deepEqual(await controls(), positions, 'A control must stay under the pointer as it appears');
    await scrub(0.39);
    await until('!document.querySelector(".partials").inert');
    for (const count of [1, 9, 10]) await click('[data-modes="' + count + '"]');
    assert.equal(await run('new Set(notes.map(n=>n[1])).size'), 4);
    await scrub(0.64);
    await until('!document.querySelector(".new-note").inert');
    await click('[data-step="0"]');
    await click('[data-step="-5"]');
    assert.equal(await run('notes[3][1]===notes[4][1] && notes[4][1]!==notes[5][1]'), true);
    await until(movie + '.currentTime>8 && !' + movie + '.seeking && ' + movie + '.readyState>=2');
    await until(movie + '.paused && !' + movie + '.hidden');
    await scrub(0.23);
    await until(movie + '.currentTime>1 && ' + movie + '.currentTime<6 && !' + movie + '.seeking');
    await until(movie + '.paused && !' + movie + '.hidden');
    await scrub(1);
    await until('!' + studio + '.inert');
    await click('[data-key="6"]');
    await until('notes.length===7');
    await scrub(0);
    await until(studio + '.inert');
    await until(movie + '.paused && ' + movie + '.hidden');
    await click('#skip-film');
    await until('!' + studio + '.inert');
    assert.equal(await run('location.hash'), '#sound');
    assert.deepEqual(errors, []);
  }
);

test(
  'stopping mid-scroll leaves legible controls and both studies respond before their final pose',
  { skip: !findChrome() },
  async (t) => {
    const { tap, run, until, errors } = await session(t, [], '');
    const stop = (anchor, fraction) =>
      run(`{const a=document.querySelector('${anchor}');
        scrollTo(0, a.getBoundingClientRect().top + scrollY - a.offsetTop * (1 - ${fraction})); true}`);
    await stop('#sound', 0.525);
    await until('getComputedStyle(document.querySelector(".new-note")).opacity==="1"');
    await stop('#motion', 0.32);
    await until('document.querySelector(".motion-study b").textContent.length>0');
    await tap('#ribbon', 0.5);
    await until('document.querySelector(".motion .tip.away")!==null');
    await stop('#color', 0.21);
    await until('document.querySelector("#plate.pair")!==null');
    await tap('#split', 0.15);
    await until('Number(document.querySelector("#split").value)<19');
    await stop('#taste', 0.9);
    await until('getComputedStyle(document.querySelector("#left-cover")).visibility==="visible"');
    await stop('#taste', 0.15);
    await until('getComputedStyle(document.querySelector("#left-cover")).visibility==="hidden"');
    assert.deepEqual(errors, []);
  }
);

test(
  'reduced motion uses one still, direct entry and no background movie transfer',
  { skip: !findChrome() },
  async (t) => {
    const { run, requests, click, until } = await session(t, ['--force-prefers-reduced-motion'], '');
    assert.ok(
      await run(
        'document.documentElement.classList.contains("still") && !document.querySelector(".ask-note").inert'
      )
    );
    assert.ok(!requests.some(([, url]) => url.includes('/film/') && url.endsWith('.mp4')));
    await click('header [data-install]');
    assert.deepEqual(
      await run(`['terminal','agent'].map(method => {
        document.querySelector('#setup [value="' + method + '"]').click();
        return [...document.querySelectorAll('#setup [data-copy]')]
          .filter(b => getComputedStyle(b).visibility === 'visible').map(b => b.dataset.copy);
      })`),
      [['#command'], ['#setup-prompt']]
    );
    await click('#setup .dismiss');
    await click('#skip-film');
    await until('!document.querySelector(".theater").inert');
    await click('[data-key="0"]');
    await until('notes.length===1');
  }
);

test(
  'a real three-way trade defeats the cover prediction and travels into an offline skill',
  { skip: !findChrome() },
  async (t) => {
    const { cwd, file } = sandbox(t);
    const { run, browser, p, click, until, errors, requests } = await session(t, [], '#taste');
    const waitForDownload = await downloads(browser, cwd);
    await until('document.querySelector(".press.ready .turntable:not([inert])")!==null');
    const covers = () => run('[...document.querySelectorAll("button.sleeve")].map(b=>b.ariaLabel)');
    const pair = await covers();
    await click('#left-cover');
    await click('#undo');
    assert.deepEqual(await covers(), pair);
    await click('#another');
    assert.notDeepEqual(await covers(), pair);
    assert.equal(await run('document.querySelector("#undo").disabled'), true);

    // The reader strongly favors big type. Ivory and a close crop together
    // outweigh it. Read only what a visitor could see on the two covers.
    const value = (label) =>
      4 * label.includes('large type') +
      3 * label.includes('ivory paper') +
      2 * label.includes('a close crop');
    let final = false;
    for (let i = 0; i < 7; i++) {
      const [a, b] = await covers();
      assert.notEqual(value(a), value(b));
      final = await run('document.querySelector("#verdict").textContent==="Your final pick"');
      await click(value(a) > value(b) ? '#left-cover' : '#right-cover');
      if (final) break;
    }
    assert.ok(final);
    assert.match(await run('document.querySelector("#verdict").textContent'), /You picked .\. Yoink picked/);
    await click('#show-rule');
    assert.equal(await run('document.querySelectorAll("#votes li").length>=5'), true);
    await click('#decisions .dismiss');
    await click('#recheck');
    await until('document.querySelector("#right-cover").ariaLabel.includes("Halo")');
    const [x, y] = await covers();
    assert.equal(Math.abs(value(x) - value(y)), 1);
    await click(value(x) > value(y) ? '#left-cover' : '#right-cover');
    assert.match(await run('document.querySelector("#verdict").textContent'), /both picked/);
    await click('#save-sleeve');
    const zip = await waitForDownload(file('yoink-sleeve.zip'));
    await checkPrompt(run, zip, 'yoink-sleeve');
    assert.ok(zip.includes('The first prediction missed on Coil.'));
    assert.ok(zip.includes('afterTests.prediction'));
    assert.ok(zip.includes('On Halo the corrected prediction held.'));
    assert.ok(zip.includes('yoink-sleeve/OFL-DM-Sans.txt'));
    assert.equal(
      requests.some(([method]) => method !== 'GET'),
      false
    );
    assert.ok(!requests.some(([, url]) => url.endsWith('/film/score.mp4')));
    await click('#undo');
    await click('#another');
    assert.match(await run('document.querySelector("#verdict").textContent'), /Too close/);
    await click('#restart');
    assert.equal(await run('document.querySelector("#undo").disabled'), true);
    assert.deepEqual(errors, []);
    if (process.platform === 'win32') return;
    const { spawnSync } = await import('node:child_process');
    const { pathToFileURL } = await import('node:url');
    assert.equal(spawnSync('unzip', ['-q', 'yoink-sleeve.zip'], { cwd }).status, 0);
    const evidence = JSON.parse(readFileSync(file('yoink-sleeve/decisions.json'), 'utf8'));
    const replay = spawnSync(process.execPath, ['scripts/prefer.mjs', 'decisions.json'], {
      cwd: file('yoink-sleeve'),
      encoding: 'utf8'
    });
    assert.equal(replay.status, 0);
    assert.equal(JSON.parse(replay.stdout).expected, evidence.test.prediction);
    assert.equal(evidence.test.hit, false);
    assert.equal(evidence.recheck.hit, true);
    assert.equal(evidence.recheck.prediction, evidence.test.choice);
    assert.equal(JSON.parse(replay.stdout).nextPrediction, evidence.recheck.prediction);
    assert.equal(JSON.parse(replay.stdout).afterTests.prediction, evidence.recheck.choice);
    assert.ok(!evidence.subjects.includes(evidence.test.subject));
    await p.send('Network.emulateNetworkConditions', {
      offline: true,
      latency: 0,
      downloadThroughput: 0,
      uploadThroughput: 0
    });
    await p.goto(pathToFileURL(file('yoink-sleeve/cover.html')).href);
    await until('!document.querySelector("#download").disabled');
    await run(
      'document.querySelector("#name").value="Ice";document.querySelector("#name").dispatchEvent(new Event("input"))'
    );
    await click('fieldset button');
    await click('#download');
    const png = await waitForDownload(file('sleeve.png'));
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [2400, 2400]);
    assert.deepEqual(errors, []);
  }
);

test(
  'the receding instrument already plays the same notes before the camera comes to rest',
  { skip: !findChrome() },
  async (t) => {
    const { p, run, until, click, errors } = await session(t, [], '');
    // Touch the visible key centers in the footage, independent of the camera fit.
    // Repeat one position on the way back, then compare to the actual keyboard.
    const sequence = [];
    /** @type {[number,number,[number,number,number][]][]} */
    const stops = [
      [
        0.8,
        335,
        [
          [4, 0.3, 0.29],
          [6, 0.64, 0.39],
          [5, 0.47, 0.34]
        ]
      ],
      [
        0.85,
        367,
        [
          [3, 0.3, 0.48],
          [6, 0.58, 0.41],
          [8, 0.78, 0.37]
        ]
      ],
      [0.8, 335, [[6, 0.64, 0.39]]]
    ];
    for (const [fraction, frame, keys] of stops) {
      await run(`scrollTo(0,document.querySelector("#sound").offsetTop*${fraction});true`);
      await until(
        `document.querySelector('.shot.playable') && !document.querySelector('#film').seeking && Math.abs(document.querySelector('#film').currentTime*24-${frame})<1.4`
      );
      for (const [i, x, y] of keys) {
        const point = await run(
          `(()=>{const r=document.querySelector('.shot').getBoundingClientRect();return {x:r.x+${x}*r.width,y:r.y+${y}*r.height}})()`
        );
        for (const type of ['mousePressed', 'mouseReleased']) {
          await p.send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
        }
        sequence.push(i);
      }
    }
    assert.equal(await run('notes.length'), sequence.length);
    await click('[data-choose="sound"]');
    await until('document.querySelector(".cinema").hidden');
    for (const i of sequence) await click('[data-key="' + i + '"]');
    const sound = await run('notes');
    assert.deepEqual(sound.slice(0, sequence.length), sound.slice(sequence.length));
    assert.equal(new Set(sound.map((n) => n[1])).size, new Set(sequence).size);
    assert.deepEqual(errors, []);
  }
);

test(
  'a missing movie still lets a visitor scrub and play the note under the pearl',
  { skip: !findChrome() },
  async (t) => {
    const { p, run, until, click, errors } = await session(t, [], '');
    await run(
      `(() => { const m = document.querySelector('#film'); m.src='data:video/mp4;base64,AAA='; m.load(); return true; })()`
    );
    await until('document.querySelector("#film").error !== null');
    const scrub = (pos) => run(`scrollTo(0,document.querySelector('#sound').offsetTop*${pos});true`);
    await scrub(0.85);
    await until('document.querySelector(".shot.playable") && document.querySelector("#film").hidden');
    const point = await run(
      `(()=>{ const r=document.querySelector('.shot').getBoundingClientRect(); return { x:r.x+.58*r.width, y:r.y+.41*r.height }; })()`
    );
    for (const type of ['mousePressed', 'mouseReleased'])
      await p.send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
    await until('notes.length===1');
    await scrub(0.39);
    await until('!document.querySelector(".partials").inert && !document.querySelector(".shot.playable")');
    await click('[data-choose="sound"]');
    await until('document.querySelector(".cinema").hidden');
    await click('[data-key="6"]');
    const sound = await run('notes');
    assert.equal(sound.length, 2);
    assert.deepEqual(sound[0], sound[1]);
    assert.deepEqual(errors, []);
  }
);

test(
  'the first prompt opens a working drawer and the next skill restores its own reference',
  {
    skip: !findChrome()
  },
  async (t) => {
    const { run, click, until, errors, requests } = await session(t, [], '#skills');
    assert.ok(!requests.some(([, url]) => url.includes('/proof/drawer/')));
    await click('#origin');
    const frame = 'document.querySelector("#postcard iframe").contentDocument';
    await until(
      `document.querySelector("#postcard").open && ${frame}?.querySelector("#decision")?.textContent`
    );
    for (const [preset, opens] of [
      [2, false],
      [1, true],
      [3, false]
    ]) {
      await run(`${frame}.querySelector("nav button:nth-child(${preset})").click()`);
      await until(`${frame}.querySelector('#pull').getAttribute('aria-expanded') === '${opens}'`);
      assert.equal(await run(`${frame}.querySelector('#decision').textContent`), opens ? 'Opens' : 'Closes');
    }
    await run(`${frame}.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape'}))`);
    assert.ok(await run('!document.querySelector("#postcard").open'));
    await click('#next');
    assert.ok(
      await run('document.querySelector("#origin").href.endsWith("/yoink-setup/references/install.md")')
    );
    assert.deepEqual(errors, []);
  }
);

test(
  'try four first runs in place, then return to the original drawer',
  { skip: !findChrome() },
  async (t) => {
    const { run, click, tap, until, errors, requests } = await session(t, [], '#made');
    const panel = 'document.querySelector("#postcard")';
    const frame = panel + '.querySelector("iframe").contentDocument';
    const audio = 'document.querySelector("#daybreak")';
    assert.equal(await run('document.querySelectorAll("#made a[aria-haspopup=dialog]").length'), 4);
    assert.ok(!requests.some(([, url]) => /\/made\/.*\.(html|wav)$/.test(url)));
    await tap('#listen-back', 0.5);
    await until(audio + '.currentTime > 0');
    await click('#score-link');
    await until(frame + '?.querySelector("#pair:enabled")');
    assert.equal(await run(audio + '.paused'), true);
    assert.deepEqual(await run(`[...${frame}.querySelectorAll('.buried span')].map(e=>e.textContent)`), [
      '2',
      '5'
    ]);
    const quality = await run(`(() => {
      const doc = ${frame};
      const node = doc.defaultView.AudioBufferSourceNode.prototype;
      const start = node.start;
      const signals = [];
      node.start = function(...args) {
        signals.push(this.buffer.getChannelData(0).slice());
        return start.apply(this, args);
      };
      for(const id of ['original','copy','pair']) doc.getElementById(id).click();
      const [original, rebuilt, pair] = signals;
      const power = samples => samples.reduce((sum,x)=>sum+x*x,0);
      return [10*Math.log10(power(original)/power(original.map((v,i)=>v-rebuilt[i]))),power(pair)/power(original)];
    })()`);
    assert.ok(quality[0] > 60 && quality[1] > 0.05 && quality[1] < 0.4, String(quality));
    await click('#postcard .dismiss');
    await click('#train');
    await until(frame + '?.querySelector("#card")');
    assert.ok(await run(panel + '.querySelector("a[download]").href.endsWith("/night-train.html")'));
    await run(frame + '.querySelector("#card").click()');
    await until(frame + '.querySelector("#card").ariaExpanded === "true"');
    await run(frame + '.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape"}))');
    assert.ok(await run('!' + panel + '.open'));
    await click('#booth');
    await until(frame + '?.querySelector("#save:enabled")');
    await run(frame + '.querySelector("#zero").click()');
    assert.equal(await run(frame + '.querySelector("#amount").value'), '0');
    await click('#postcard .dismiss');
    await click('#tide');
    await until(frame + '?.querySelector("[value=A]")');
    assert.equal(await run(frame + '.querySelector("output").textContent'), '');
    for (const choice of ['A', 'B']) {
      await run(frame + '.querySelector("[value=' + choice + ']").click()');
      await until(frame + '.querySelector("[value=' + choice + ']").ariaPressed === "true"');
      await until(frame + '.querySelector("output").textContent.includes("B")');
    }
    assert.equal(await run('location.hash'), '#made');
    await click('#postcard .dismiss');
    await click('#origin');
    await until(frame + '?.querySelector("#pull")');
    assert.ok(await run(panel + '.querySelector("a:not([download])").href.endsWith("/learned.md")'));
    assert.deepEqual(errors, []);
  }
);
