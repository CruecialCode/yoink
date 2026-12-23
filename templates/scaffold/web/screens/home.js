// home: a composition of components. Layout only; every string through t().
import { t } from '../src/lib/t.js';
import { button } from '../components/button/button.js';

export function home() {
  const root = document.createElement('main');
  root.className = 'home';

  const title = document.createElement('h1');
  title.textContent = t('example.title');

  const body = document.createElement('p');
  body.textContent = t('example.body');

  const actions = document.createElement('div');
  actions.className = 'home-actions';
  actions.append(
    button({ label: t('example.action') }),
    button({ label: t('example.disabled'), disabled: true }),
  );

  root.append(title, body, actions);
  return root;
}
