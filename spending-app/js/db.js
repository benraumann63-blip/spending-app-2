// The only file that touches the phone's database (IndexedDB).

const DB_NAME = 'spending-tracker';
const DB_VERSION = 1; // raise this when stores are added in later steps
const STORE = 'state';

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('The database is blocked by another open copy of the app.'));
  });
}

// Runs one database action on a fresh connection and waits until it is safely finished.
async function attempt(mode, action) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = action(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

// iPhones can drop the database connection while an app is switched away, and then
// the next action fails even though the data is fine. So a failed action is tried
// once more on a brand new connection. A full phone is reported straight away.
async function run(mode, action) {
  try {
    return await attempt(mode, action);
  } catch (error) {
    if (error?.name === 'QuotaExceededError') throw error;
    await new Promise((resolve) => setTimeout(resolve, 200));
    return attempt(mode, action);
  }
}

export const load = (key) => run('readonly', (store) => store.get(key));
export const save = (key, value) => run('readwrite', (store) => store.put(value, key));
export const remove = (key) => run('readwrite', (store) => store.delete(key));
