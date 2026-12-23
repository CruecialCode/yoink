// toast: a list that keeps the three newest toasts, each rising in on the next frame.
// evidence: screens/motion/toast-enter.desktop.trace.json, ledger motion-toast-enter-desktop
const KEEP = 3;

export function toastList() {
  const list = document.createElement('ol');
  list.className = 'toasts';
  list.setAttribute('role', 'status');
  return list;
}

export function pushToast(list, label) {
  const li = document.createElement('li');
  li.className = 'toast';
  li.setAttribute('data-toast', '');
  li.textContent = label;
  list.appendChild(li);
  while (list.children.length > KEEP) list.removeChild(list.firstElementChild);
  li.getBoundingClientRect();
  requestAnimationFrame(() => li.classList.add('in'));
  return li;
}
