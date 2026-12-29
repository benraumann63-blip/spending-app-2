// Storage safety. Keeps a second copy of your data in localStorage (a separate place
// from the database) and a small record of when the app was opened and saved, so it can
// tell "nothing saved yet" apart from "the phone cleared my data".

const DIAG_KEY = 'spendingDiag';
const COPY_KEY = 'spendingSafetyCopy';

function read(key) {
  try {
    const text = localStorage.getItem(key);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function drop(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    // nothing to do
  }
}

export const readDiag = () => read(DIAG_KEY) ?? {};
const updateDiag = (changes) => write(DIAG_KEY, { ...readDiag(), ...changes });

// Called once each time the app opens.
export function recordLaunch(now = new Date().toISOString()) {
  const old = readDiag();
  drop('spendingLastFileMirror'); // left over from the test version
  return updateDiag({ firstOpen: old.firstOpen ?? now, launches: (old.launches ?? 0) + 1 });
}

export const readSafetyCopy = () => read(COPY_KEY);

// Call after every change. hasData is false once everything has been deleted on purpose.
// Returns false if the copy did not fit.
export function keepSafetyCopy(backup, hasData) {
  updateDiag({ lastDataSaveAt: hasData ? new Date().toISOString() : null });
  if (!hasData) {
    drop(COPY_KEY);
    return true;
  }
  const saved = write(COPY_KEY, backup);
  if (!saved) drop(COPY_KEY); // an out-of-date copy would be worse than none
  return saved;
}
