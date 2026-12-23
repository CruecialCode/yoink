// An in-memory backend: the default until the clone needs a real one. Data lives as long as the
// page does.

export function createLocalBackend(seed = {}) {
  const store = new Map(Object.entries(seed).map(([k, items]) => [k, items.map((i) => ({ ...i }))]));
  const listeners = new Map();
  let next = 1;

  const items = (collection) => {
    if (!store.has(collection)) store.set(collection, []);
    return store.get(collection);
  };
  const notify = (collection) => {
    const snapshot = items(collection).map((i) => ({ ...i }));
    for (const fn of listeners.get(collection) || []) fn(snapshot);
  };

  return {
    async list(collection) {
      return items(collection).map((i) => ({ ...i }));
    },
    async get(collection, id) {
      const found = items(collection).find((i) => i.id === id);
      return found ? { ...found } : null;
    },
    async put(collection, item) {
      const list = items(collection);
      const stored = { ...item, id: item.id ?? `local-${next++}` };
      const at = list.findIndex((i) => i.id === stored.id);
      if (at === -1) list.push(stored);
      else list[at] = stored;
      notify(collection);
      return { ...stored };
    },
    async remove(collection, id) {
      const list = items(collection);
      const at = list.findIndex((i) => i.id === id);
      if (at === -1) return false;
      list.splice(at, 1);
      notify(collection);
      return true;
    },
    subscribe(collection, fn) {
      if (!listeners.has(collection)) listeners.set(collection, new Set());
      listeners.get(collection).add(fn);
      return () => listeners.get(collection).delete(fn);
    },
  };
}
