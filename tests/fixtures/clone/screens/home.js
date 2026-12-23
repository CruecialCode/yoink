// home: the toasts page. Layout only; every string through t().
import { t } from '../src/lib/t.js';
import { button } from '../components/button/button.js';
import { pushToast, toastList } from '../components/toast/toast.js';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};

export function home() {
  const root = el('main', 'page');
  const list = toastList();
  const empty = el('p', 'muted empty', t('home.no-toasts-yet'));
  empty.id = 'empty';
  const sync = () => { empty.hidden = list.children.length > 0; };
  let n = 0;
  const row = el('div', 'row');
  row.append(
    button({ label: t('home.render-a-toast'), variant: 'primary', icon: true, id: 'render', onPress: () => {
      n += 1;
      pushToast(list, t('home.toast-number').replace('{n}', String(n)));
      sync();
    } }),
    button({ label: t('home.clear'), id: 'clear', onPress: () => { list.textContent = ''; sync(); } }),
  );
  const link = el('a', null, t('home.about-this-page'));
  link.href = '/about';
  const foot = el('p', 'muted');
  foot.append(link);
  root.append(el('h1', null, t('home.toasts-on-time')), el('p', null, t('home.intro')), row, empty, list, foot);
  sync();
  return root;
}
