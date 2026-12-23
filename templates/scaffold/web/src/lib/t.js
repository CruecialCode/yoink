// Every user-facing string comes from copy/catalog.json through t('key').
let catalog = {};
const warned = new Set();
const dev = ['127.0.0.1', 'localhost', '[::1]', ''].includes(globalThis.location?.hostname ?? '');

export async function loadCatalog(url = '/copy/catalog.json') {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`copy catalogue: ${url} answered ${res.status}`);
  catalog = await res.json();
  return catalog;
}

export function t(key) {
  if (Object.prototype.hasOwnProperty.call(catalog, key)) return catalog[key];
  if (dev && !warned.has(key)) {
    warned.add(key);
    console.warn(`t(): no "${key}" in copy/catalog.json`);
  }
  return key;
}
