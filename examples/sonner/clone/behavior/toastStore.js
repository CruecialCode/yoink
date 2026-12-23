// Zero-context Observer singleton for imperative notification dispatch.
// evidence: build.md#state-and-data-model, ledger int-observer-store

const MAX_HISTORY_SIZE = 100;
let nextId = 1;

function resolveId(data) {
  if (typeof data?.id === 'number') return data.id;
  if (typeof data?.id === 'string' && data.id.length > 0) return data.id;
  return nextId++;
}

function isHttpResponse(value) {
  return (
    value &&
    typeof value === 'object' &&
    'ok' in value &&
    typeof value.ok === 'boolean' &&
    'status' in value &&
    typeof value.status === 'number'
  );
}

class NotificationObserver {
  constructor() {
    this.subscribers = [];
    this.items = [];
    this.dismissed = new Set();
    this.pendingDismissals = new Map();
  }

  subscribe = (listener) => {
    this.subscribers.push(listener);
    this.getActiveItems().forEach((item) => listener(item));
    return () => {
      const idx = this.subscribers.indexOf(listener);
      if (idx !== -1) this.subscribers.splice(idx, 1);
    };
  };

  publish = (payload) => {
    this.subscribers.forEach((listener) => listener(payload));
  };

  trimHistory = () => {
    let excess = this.items.length - MAX_HISTORY_SIZE;
    if (excess <= 0) return;
    this.items = this.items.filter((item) => {
      if (excess > 0 && this.dismissed.has(item.id)) {
        this.dismissed.delete(item.id);
        excess -= 1;
        return false;
      }
      return true;
    });
  };

  create = (data) => {
    const { message, ...rest } = data;
    const id = resolveId(data);

    const pending = this.pendingDismissals.get(id);
    if (pending !== undefined) {
      cancelAnimationFrame(pending);
      this.pendingDismissals.delete(id);
      this.dismissed.delete(id);
    }

    const wasDismissed = this.dismissed.has(id);
    const dismissible = data.dismissible === undefined ? true : data.dismissible;

    if (wasDismissed) {
      this.dismissed.delete(id);
      this.items = this.items.filter((item) => item.id !== id);
    }

    const existing = wasDismissed ? undefined : this.items.find((item) => item.id === id);

    if (existing) {
      const updated = { ...existing, ...data, id, dismissible, title: message };
      this.items = this.items.map((item) => (item.id === id ? updated : item));
      this.publish(updated);
    } else {
      const created = { title: message, ...rest, dismissible, id };
      this.publish(created);
      this.items = [...this.items, created];
      this.trimHistory();
    }

    return id;
  };

  dismiss = (id) => {
    if (id === undefined || id === null) {
      this.getActiveItems().forEach((item) => {
        this.dismissed.add(item.id);
        this.subscribers.forEach((listener) => listener({ id: item.id, dismiss: true }));
      });
      return id;
    }

    this.dismissed.add(id);
    const prior = this.pendingDismissals.get(id);
    if (prior !== undefined) cancelAnimationFrame(prior);

    this.pendingDismissals.set(
      id,
      requestAnimationFrame(() => {
        this.pendingDismissals.delete(id);
        this.subscribers.forEach((listener) => listener({ id, dismiss: true }));
      }),
    );

    return id;
  };

  message = (message, data) => this.create({ ...data, message, type: undefined });
  success = (message, data) => this.create({ ...data, message, type: 'success' });
  info = (message, data) => this.create({ ...data, message, type: 'info' });
  warning = (message, data) => this.create({ ...data, message, type: 'warning' });
  error = (message, data) => this.create({ ...data, message, type: 'error' });
  loading = (message, data) => this.create({ ...data, message, type: 'loading' });

  custom = (renderFn, data) => {
    const id = resolveId(data);
    this.create({ ...data, jsx: renderFn(id), id, type: undefined });
    return id;
  };

  promise = (promiseOrFactory, data) => {
    if (!data) return undefined;

    let id;
    if (data.loading !== undefined) {
      id = this.create({
        ...data,
        promise: promiseOrFactory,
        type: 'loading',
        message: data.loading,
        description: typeof data.description !== 'function' ? data.description : undefined,
      });
    }

    const p = Promise.resolve(typeof promiseOrFactory === 'function' ? promiseOrFactory() : promiseOrFactory);
    let shouldDismiss = id !== undefined;
    let outcome;

    const settled = p
      .then(async (response) => {
        outcome = ['resolve', response];
        if (isHttpResponse(response) && !response.ok) {
          shouldDismiss = false;
          const errMsg = typeof data.error === 'function' ? await data.error(`HTTP error! status: ${response.status}`) : data.error;
          const desc = typeof data.description === 'function' ? await data.description(`HTTP error! status: ${response.status}`) : data.description;
          this.create({ id, type: 'error', description: desc, message: errMsg });
        } else if (response instanceof Error) {
          shouldDismiss = false;
          const errMsg = typeof data.error === 'function' ? await data.error(response) : data.error;
          const desc = typeof data.description === 'function' ? await data.description(response) : data.description;
          this.create({ id, type: 'error', description: desc, message: errMsg });
        } else if (data.success !== undefined) {
          shouldDismiss = false;
          const okMsg = typeof data.success === 'function' ? await data.success(response) : data.success;
          const desc = typeof data.description === 'function' ? await data.description(response) : data.description;
          this.create({ id, type: 'success', description: desc, message: okMsg });
        }
      })
      .catch(async (err) => {
        outcome = ['reject', err];
        if (data.error !== undefined) {
          shouldDismiss = false;
          const errMsg = typeof data.error === 'function' ? await data.error(err) : data.error;
          const desc = typeof data.description === 'function' ? await data.description(err) : data.description;
          this.create({ id, type: 'error', description: desc, message: errMsg });
        }
      })
      .finally(() => {
        if (shouldDismiss) {
          this.dismiss(id);
          id = undefined;
        }
        data.finally?.();
      });

    const unwrap = () =>
      new Promise((resolve, reject) =>
        settled.then(() => (outcome[0] === 'reject' ? reject(outcome[1]) : resolve(outcome[1]))).catch(reject),
      );

    if (typeof id !== 'string' && typeof id !== 'number') {
      return { unwrap };
    }
    return Object.assign(id, { unwrap });
  };

  getActiveItems = () => this.items.filter((item) => !this.dismissed.has(item.id));
  getHistory = () => this.items;
}

export const notificationStore = new NotificationObserver();

export const notify = Object.assign(
  (message, data) => notificationStore.message(message, data),
  {
    message: notificationStore.message,
    success: notificationStore.success,
    info: notificationStore.info,
    warning: notificationStore.warning,
    error: notificationStore.error,
    loading: notificationStore.loading,
    promise: notificationStore.promise,
    custom: notificationStore.custom,
    dismiss: notificationStore.dismiss,
    getActiveItems: notificationStore.getActiveItems,
    getHistory: notificationStore.getHistory,
  },
);
