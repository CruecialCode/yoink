import { collection } from './collection.mjs';
import { print } from './prints.mjs';

const get = (id) => document.getElementById(id);
const inks = [
  ['#ff5312', '#170f0a'],
  ['#171514', '#f7eee4'],
  ['#f6eddf', '#171511'],
  ['#a888ff', '#1a102b'],
  ['#191716', '#ff722a'],
  ['#ffd655', '#161612'],
  ['#ff5c16', '#161214'],
  ['#f6efe3', '#160f0b'],
  ['#181515', '#f8ede5'],
  ['#abe3c2', '#15170f'],
  ['#e9ded0', '#141210'],
  ['#171513', '#fff2df']
];

function copyButton(button) {
  const label = button.querySelector('span'),
    icon = button.querySelector('use'),
    original = label.textContent;
  let timer;
  const reset = () => {
    clearTimeout(timer);
    label.textContent = original;
    icon.setAttribute('href', '#copy');
  };
  button.onclick = async () => {
    const source = document.querySelector(button.dataset.copy);
    if (!source || button.disabled) return;
    button.disabled = true;
    try {
      await navigator.clipboard.writeText(source.textContent);
      if (document.querySelector(button.dataset.copy) !== source) return;
      icon.setAttribute('href', '#check');
      label.textContent = 'Copied';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(source);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
      label.textContent = 'Copy selection';
    } finally {
      button.disabled = false;
      clearTimeout(timer);
      timer = setTimeout(reset, 2400);
    }
  };
  return reset;
}

export function library() {
  const base = document.querySelector('meta[property="og:url"]').content;
  function attachFiles(prompt) {
    const context = document.createElement('span');
    context.className = 'copy-context';
    context.setAttribute('aria-hidden', 'true');
    const files = prompt.dataset.files.split(' ').map((path) => new URL(path, base).href);
    const project = document.querySelector('header .repo').href;
    const skill = prompt.dataset.skill || 'yoink';
    const task =
      skill === 'yoink-setup'
        ? 'Follow the install guide. Preserve existing work and install only in this project.'
        : 'Start from the linked material. Use a fresh case to test what you learned. Keep existing work intact.';
    context.textContent = '\n\n' + files.join('\n') + '\nUse ' + skill + ' from ' + project + '. ' + task;
    prompt.append(context);
  }
  document.querySelectorAll('[data-files]').forEach(attachFiles);
  const shelf = document.querySelector('.shelf'),
    cards = get('examples'),
    menu = get('volumes');
  const clear = new Map(
    [...document.querySelectorAll('[data-copy]')].map((b) => [b.dataset.copy, copyButton(b)])
  );
  const compact = matchMedia('(max-width:720px)');
  const origin = get('origin');
  let index = 0;
  function choose(value) {
    const n = collection.length;
    index = (value + n) % n;
    const item = collection[index];
    menu.selectedIndex = index;
    const ref = item.files.split(' ')[0];
    origin.querySelector('span').textContent = item.origin;
    origin.href =
      item.example ||
      (ref.endsWith('.md') ? document.querySelector('header .repo').href + '/blob/main/' + ref : ref);
    if (item.example) origin.setAttribute('aria-haspopup', 'dialog');
    else origin.removeAttribute('aria-haspopup');
    get('read-skill').href =
      'https://github.com/CruecialCode/yoink-skills/blob/main/skills/' + item.name + '/SKILL.md';
    for (let j = 0; j < n; j++) {
      const active = j === index;
      const spine = shelf.children[j],
        example = cards.children[j];
      spine.setAttribute('aria-pressed', String(active));
      spine.tabIndex = active && !compact.matches ? 0 : -1;
      example.classList.toggle('chosen', active);
      example.setAttribute('aria-hidden', String(!active));
    }
    clear.get('#examples .chosen')();
  }
  for (const [i, guide] of collection.entries()) {
    const number = String(i + 1).padStart(2, '0');
    const book = document.createElement('button');
    book.className = 'book';
    book.setAttribute('aria-label', guide.title);
    const [face, type] = inks[i];
    book.style.setProperty('--face', face);
    book.style.setProperty('--type', type);
    book.innerHTML = `<span class="edge" aria-hidden="true"><b>${number}</b><span>${guide.title}</span><i></i></span>
      <span class="cover" aria-hidden="true"><span class="sigil"></span><b>${number}</b>${print(i)}<span>${i === 0 ? 'The method' : guide.title}</span></span>`;
    book.onclick = () => choose(i);
    shelf.append(book);
    const example = document.createElement('blockquote');
    example.textContent = guide.prompt;
    example.dataset.files = guide.files;
    example.dataset.skill = guide.name;
    attachFiles(example);
    cards.append(example);
    menu.add(new Option(number + '  ' + guide.title, i));
  }
  get('previous').onclick = () => choose(index - 1);
  get('next').onclick = () => choose(index + 1);
  menu.onchange = () => choose(menu.selectedIndex);
  shelf.onkeydown = (e) => {
    const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: collection.length - 1 };
    if (!Object.hasOwn(next, e.key)) return;
    e.preventDefault();
    choose(next[e.key]);
    shelf.children[index].focus({ preventScroll: true });
  };
  let touch;
  shelf.addEventListener(
    'touchstart',
    (e) => {
      touch = e.touches[0];
    },
    { passive: true }
  );
  shelf.addEventListener('touchend', (e) => {
    if (!touch || menu.offsetWidth === 0) return;
    const dx = e.changedTouches[0].clientX - touch.clientX;
    const dy = e.changedTouches[0].clientY - touch.clientY;
    if (Math.abs(dx) > Math.max(38, Math.abs(dy) * 2)) choose(index - Math.sign(dx));
    touch = null;
  });
  choose(index);
  compact.addEventListener('change', () => choose(index));
  get('setup').addEventListener('close', () => clear.forEach((fn) => fn()));
}
