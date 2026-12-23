// The backend interface. Screens and components reach data only through `backend` from
// ./index.js, never through the network directly, so the store, the API or the AI provider can
// be swapped by changing one file.
//
// An implementation is an object with these methods, all async:
//   list(collection)            -> array of items, oldest first
//   get(collection, id)         -> the item, or null
//   put(collection, item)       -> the stored item; assigns item.id when it has none
//   remove(collection, id)      -> true when something was removed
//   subscribe(collection, fn)   -> unsubscribe(); fn(items) runs after every change
//
// Items are plain JSON objects. A remote implementation lives beside this file as
// backend.<name>.js and is chosen in index.js.

export const BACKEND_METHODS = ['list', 'get', 'put', 'remove', 'subscribe'];

export function assertBackend(impl) {
  for (const name of BACKEND_METHODS) {
    if (typeof impl?.[name] !== 'function') throw new Error(`backend implementation lacks ${name}()`);
  }
  return impl;
}
