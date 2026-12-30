/** Small private store on this phone, one database per purpose. */
export function phoneStore<T>(database: string, table: string, keyPath?: string) {
  const open = () => new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(database, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(table, keyPath ? { keyPath } : undefined); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  async function run<R>(mode: IDBTransactionMode, action: (s: IDBObjectStore) => IDBRequest<R>): Promise<R> {
    const db = await open();
    try {
      return await new Promise<R>((resolve, reject) => {
        const tx = db.transaction(table, mode);
        const req = action(tx.objectStore(table));
        tx.oncomplete = () => resolve(req.result);
        tx.onerror = tx.onabort = () => reject(tx.error ?? req.error);
      });
    } finally { db.close(); }
  }
  return {
    put: (value: T, key?: string) => run("readwrite", (s) => (key === undefined ? s.put(value) : s.put(value, key))),
    get: (key: string) => run<T | undefined>("readonly", (s) => s.get(key)),
    all: () => run<T[]>("readonly", (s) => s.getAll()),
    remove: (key: string) => run("readwrite", (s) => s.delete(key)),
    clear: () => run("readwrite", (s) => s.clear()),
  };
}
