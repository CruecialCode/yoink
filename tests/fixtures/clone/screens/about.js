// about: where the scenario goes and comes back from. Layout only.
import { t } from '../src/lib/t.js';

export function about() {
  const root = document.createElement('main');
  root.className = 'page';
  const h1 = document.createElement('h1');
  h1.textContent = t('about.about');
  const p = document.createElement('p');
  p.textContent = t('about.this-page-exists-so-a');
  const back = document.createElement('p');
  const a = document.createElement('a');
  a.href = '/';
  a.textContent = t('about.back-to-the-toasts');
  back.append(a);
  root.append(h1, p, back);
  return root;
}
