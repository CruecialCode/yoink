// Every user-facing string comes from copy/catalog.json through t('key').
import catalog from '../../copy/catalog.json';

const warned = new Set();

export function t(key) {
  if (Object.prototype.hasOwnProperty.call(catalog, key)) return catalog[key];
  if (import.meta.env?.DEV && !warned.has(key)) {
    warned.add(key);
    console.warn(`t(): no "${key}" in copy/catalog.json`);
  }
  return key;
}
