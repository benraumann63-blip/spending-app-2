// The only file that touches the phone's database (IndexedDB).

const DB_NAME = 'spending-tracker';
const DB_VERSION = 2;
const LISTS = ['transactions', 'imports', 'rules', 'subscriptions'];
const ALL = [...LISTS, 'settings'];

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const name of LISTS) db.createObjectStore(name, { keyPath: 'id' });
      db.createObjectStore('settings');
      // Version 1 (the test app) only kept a file summary.
      if (db.objectStoreNames.contains('state')) db.deleteObjectStore('state');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('The database is blocked by another open copy of the app.'));
  });
}

// One all-or-nothing transaction on a fresh connection.
async function attempt(mode, work) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(ALL, mode);
      let result;
      transaction.oncomplete = () => resolve(result?.());
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
      result = work(transaction);
    });
  } finally {
    db.close();
  }
}

// iPhones can drop the database connection while an app is switched away, so a failed
// action is tried once more on a new connection. A full phone is reported straight away.
async function run(mode, work) {
  try {
    return await attempt(mode, work);
  } catch (error) {
    if (error?.name === 'QuotaExceededError') throw error;
    await new Promise((resolve) => setTimeout(resolve, 200));
    return attempt(mode, work);
  }
}

export const readAll = () => run('readonly', (tx) => {
  const lists = LISTS.map((name) => tx.objectStore(name).getAll());
  const settings = tx.objectStore('settings').get('main');
  return () => ({
    ...Object.fromEntries(LISTS.map((name, i) => [name, lists[i].result])),
    settings: settings.result ?? null,
  });
});

// put: { list: [items] }, remove: { list: [ids] }, settings: object
export const writeChanges = ({ put = {}, remove = {}, settings }) => run('readwrite', (tx) => {
  for (const [name, items] of Object.entries(put)) {
    for (const item of items) tx.objectStore(name).put(item);
  }
  for (const [name, ids] of Object.entries(remove)) {
    for (const id of ids) tx.objectStore(name).delete(id);
  }
  if (settings) tx.objectStore('settings').put(settings, 'main');
});

// Replaces everything in one step (used by restore and "delete all").
export const replaceAll = (data) => run('readwrite', (tx) => {
  for (const name of LISTS) {
    const store = tx.objectStore(name);
    store.clear();
    for (const item of data[name]) store.put(item);
  }
  tx.objectStore('settings').put(data.settings, 'main');
});
