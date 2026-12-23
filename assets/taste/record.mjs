import { challenge, infer, trade } from '../../skills/yoink-distill/scripts/priority.mjs';
import { printCover } from './cover.mjs';
import { onSave } from '../transfer.mjs';

const get = (id) => document.getElementById(id);
const albums = [
  ['poppy', 'Bloom'],
  ['nautilus', 'Tide'],
  ['moth', 'Moth'],
  ['coil', 'Coil'],
  ['halo', 'Halo']
];
const cues = [
  ['small type', 'large type'],
  ['dark paper', 'ivory paper'],
  ['the whole subject', 'a close crop']
];
const describe = (bits) => [...bits].map((bit, i) => cues[i][bit]);
const letter = (i) => (i === 0 ? 'A' : 'B');
const shuffle = (pair) => (Math.random() < 0.5 ? pair : pair.slice().reverse());

function contrast([a, b]) {
  const changed = (bits) =>
    describe(bits)
      .filter((_, i) => a[i] !== b[i])
      .join(' and ');
  return changed(a) + ' over ' + changed(b);
}
function summary({ pair, choice, prediction }) {
  if (choice === null) return 'Too close to call.';
  const picked = letter(pair.indexOf(choice));
  if (prediction === choice) return 'You both picked ' + picked + '.';
  return 'You picked ' + picked + '. Yoink picked ' + letter(pair.indexOf(prediction)) + '.';
}
async function photo(src) {
  const pic = new Image();
  pic.src = src;
  await pic.decode();
  return pic;
}

export async function record(notice, customNote) {
  const press = document.querySelector('.press');
  const slots = [get('left-cover'), get('right-cover')];
  const undo = get('undo'),
    skip = get('another'),
    reset = get('restart'),
    save = get('save-sleeve');
  const again = get('recheck'),
    keep = get('keep-sleeve');
  const verdict = get('verdict'),
    why = get('why'),
    brief = get('brief');
  const original = brief.textContent,
    votes = [],
    revealed = new Set();
  const load = ([id]) => photo(new URL(id + '.webp', import.meta.url).href);
  const images = await Promise.all(albums.slice(0, 4).map(load));
  await document.fonts.load('530 48px "DM Sans"');
  const raven = document.querySelector('.shot img');
  const printMaster = () =>
    printCover(get('master-sleeve').querySelector('canvas'), raven, 'Thief', 0, '100');
  if (raven.naturalWidth) printMaster();
  else raven.addEventListener('load', printMaster, { once: true });

  let question, result, firstTest;
  const examples = () => votes.map((v) => v.ranking);
  function deal(previous) {
    result = null;
    const { next, candidates } = infer(examples());
    const last = candidates.length === 1;
    if (previous) question = previous;
    else {
      const choices = last ? challenge(candidates[0]) : next;
      const prediction = last ? choices[0] : null;
      question = { pair: shuffle(choices), album: last ? 3 : Math.floor(votes.length / 2), prediction };
    }
    const { pair, album } = question;
    press.classList.remove('finished');
    get('sleeve-prompt').hidden = true;
    press.removeAttribute('data-winner');
    const title = albums[album][1];
    for (const [i, slot] of slots.entries()) {
      printCover(slot.querySelector('canvas'), images[album], title, album + 1, pair[i]);
      slot.disabled = false;
      slot.querySelector('span').textContent = letter(i);
      slot.setAttribute(
        'aria-label',
        'Choose ' + letter(i) + ', ' + title + ', ' + describe(pair[i]).join(', ')
      );
    }
    const correction = album === 4;
    brief.textContent = correction
      ? 'Same trade, new artwork. The ridges come from ' + question.sound + '. Yoink has made its next pick.'
      : last
        ? 'A new subject. Three decisions in conflict. Yoink has already picked a side.'
        : original;
    verdict.textContent = correction
      ? 'Try the new rule'
      : last
        ? 'Your final pick'
        : votes.length
          ? candidates.length + ' possible rules left'
          : 'Which would you press?';
    why.textContent = last
      ? 'Which cover would you release?'
      : votes.length
        ? 'Choose again or pass on this pair.'
        : 'Yoink will watch the type, paper and crop.';
    undo.disabled = votes.length === 0;
    skip.hidden = false;
    reset.hidden = true;
    press.querySelector('.give').hidden = true;
    press.classList.add('ready');
  }

  function reveal() {
    const { test, recheck, priorities } = result;
    const [one, two, three] = priorities;
    const current = recheck ?? test;
    const conflict = recheck && test.choice !== null && recheck.hit === false;
    const corrected = recheck && test.hit === false && recheck.hit;
    const learn = !recheck && test.hit !== true;
    const showBoth = !current.hit;
    verdict.textContent = summary(current);
    brief.textContent = conflict
      ? 'You chose differently on Coil and Halo. Ask about the artwork before using a fixed rule.'
      : corrected
        ? 'Twice you chose ' + two + ' and ' + three + ' together over ' + one + '.'
        : test.hit === false
          ? 'Yoink put ' + one + ' first. You kept ' + two + ' and ' + three + ' together.'
          : 'Yoink put ' + one + ' ahead of ' + two + ' and ' + three + ' together.';
    why.textContent = current.replay
      ? 'A replay. Use fresh work to check the rule.'
      : current.hit === null
        ? 'No vote counted.'
        : conflict
          ? 'The skill will flag this for review.'
          : corrected
            ? 'The correction held on a second cover.'
            : learn
              ? 'Can the other two win again?'
              : 'One correct prediction on new work.';
    press.classList.add('finished');
    if (!showBoth) press.dataset.winner = letter(current.pair.indexOf(current.choice));
    for (const [i, slot] of slots.entries()) {
      slot.disabled = true;
      const label =
        current.pair[i] === current.choice
          ? 'You'
          : current.pair[i] === current.prediction
            ? 'Yoink'
            : letter(i);
      slot.querySelector('span').textContent = label;
      slot.setAttribute('aria-label', letter(i) + ', ' + label + ', ' + describe(current.pair[i]).join(', '));
    }
    undo.disabled = false;
    skip.hidden = true;
    reset.hidden = false;
    press.querySelector('.give').hidden = false;
    again.hidden = !learn;
    again.textContent = test.choice === null ? 'Try another cover' : 'Test the correction';
    save.hidden = learn;
    keep.hidden = !learn;
    get('order').textContent =
      'Your first ' +
      votes.length +
      ' picks fit one order, from strongest to weakest. ' +
      priorities.join(' → ') +
      '.';
    const list = get('votes');
    list.replaceChildren();
    for (const { question: q, ranking } of votes) {
      const item = document.createElement('li');
      item.textContent = albums[q.album][1] + ' · ' + contrast(ranking) + '.';
      list.append(item);
    }
    get('held').textContent = 'Coil · ' + summary(test) + (recheck ? ' Halo · ' + summary(recheck) : '');
  }

  function choose(index) {
    const { pair, album, prediction } = question;
    if (result) return;
    if (prediction === null) {
      votes.push({ question, ranking: [pair[index], pair[1 - index]] });
      deal();
      return;
    }
    const [rule] = infer(examples()).candidates;
    const priorities = [...rule.order].map((i) => cues[i][rule.prefer[i]]);
    const choice = index === null ? null : pair[index];
    const trial = {
      subject: albums[album][0],
      pair,
      prediction,
      choice,
      hit: choice === null ? null : choice === prediction,
      replay: revealed.has(album)
    };
    revealed.add(album);
    result = firstTest
      ? { ...firstTest, recheck: trial }
      : {
          cues,
          examples: examples(),
          subjects: votes.map((v) => albums[v.question.album][0]),
          rule,
          priorities,
          test: trial
        };
    reveal();
    if (document.activeElement === document.body)
      (again.hidden ? save : again).focus({ preventScroll: true });
  }
  slots.forEach((slot, i) => {
    slot.onclick = (e) => {
      if (e.detail < 2) choose(i);
    };
  });
  skip.onclick = () => {
    if (question.prediction !== null) {
      choose(null);
      return;
    }
    deal({ ...question, album: (question.album + 1) % 3 });
    why.textContent = 'Same choice, different artwork. No vote counted.';
  };
  undo.onclick = () => {
    if (result) deal(question);
    else if (firstTest) {
      result = firstTest;
      firstTest = null;
      const { pair, prediction } = result.test;
      const saved = result;
      deal({ pair, prediction, album: 3 });
      result = saved;
      reveal();
    } else deal(votes.pop().question);
  };
  reset.onclick = () => {
    votes.length = 0;
    firstTest = null;
    deal();
  };
  get('show-rule').onclick = () => get('decisions').showModal();

  again.onclick = async () => {
    const attempt = result;
    const note = customNote();
    const { prediction, pair } = trade(attempt.rule, [attempt.test.choice]);
    again.disabled = true;
    again.textContent = 'Making the sleeve…';
    let sound = 'the opening note';
    try {
      let sleeve;
      if (note) {
        try {
          const { halo } = await import('./halo.mjs');
          sleeve = await photo(halo(note));
          sound = 'your note';
        } catch {
          /* A pre-rendered sculpture keeps the test available without WebGL. */
        }
      }
      sleeve ??= await load(albums[4]);
      if (result !== attempt) return;
      images[4] = sleeve;
      firstTest = attempt;
      deal({ pair: shuffle(pair), prediction, album: 4, sound });
      slots[0].focus({ preventScroll: true });
    } catch {
      notice('Could not load the new cover. Please try again.');
    } finally {
      again.disabled = false;
      again.textContent = 'Test the correction';
    }
  };
  onSave([keep, save], async () => {
    const snapshot = result,
      art = images[question.album].src;
    const { saveSleeve } = await import('./sleeve.mjs');
    await saveSleeve(snapshot, art);
    if (snapshot !== result) return;
    get('sleeve-prompt').hidden = false;
    if (get('decisions').open) get('decisions').close();
  });
  deal();
}
