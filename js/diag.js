// Storage check. Keeps a small record in localStorage (a separate place from the
// database) so the app can tell the difference between "nothing saved yet",
// "the phone's database is slow or broken" and "the phone cleared my data".
// It also keeps a second copy of the last file summary.

const DIAG_KEY = 'spendingDiag';
const MIRROR_KEY = 'spendingLastFileMirror';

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

export const readDiag = () => read(DIAG_KEY);

// Called once each time the app opens.
export function recordLaunch(now = new Date().toISOString()) {
  const old = read(DIAG_KEY);
  const diag = {
    firstOpen: old?.firstOpen ?? now,
    launches: (old?.launches ?? 0) + 1,
    lastLaunch: now,
    lastSaveAt: old?.lastSaveAt ?? null,
  };
  const storageOk = write(DIAG_KEY, diag);
  return { ...diag, seenBefore: Boolean(old), storageOk };
}

export function recordSave(now = new Date().toISOString()) {
  write(DIAG_KEY, { ...(read(DIAG_KEY) ?? {}), lastSaveAt: now });
}

export function recordForget() {
  write(DIAG_KEY, { ...(read(DIAG_KEY) ?? {}), lastSaveAt: null });
  try {
    localStorage.removeItem(MIRROR_KEY);
  } catch {
    // nothing to do
  }
}

export const readMirror = () => read(MIRROR_KEY);
export const writeMirror = (record) => write(MIRROR_KEY, record);

// Says in plain words what the storage check found.
export function explainStorage({ readState, hadRecord, restored, lastSaveText, seenBefore }) {
  if (readState === 'timeout') {
    return {
      tone: 'warn',
      text: "The phone's database did not answer in time. Your data is probably still there. Tap Try again, or close the app completely and reopen it.",
    };
  }
  if (readState === 'error') {
    return {
      tone: 'warn',
      text: "The phone's database gave an error. Tap Try again, or close the app completely and reopen it.",
    };
  }
  if (restored) {
    return {
      tone: 'warn',
      text: 'The database was empty, but a second copy was found and put back. Please tell Claude this happened.',
    };
  }
  if (hadRecord) return { tone: 'good', text: 'Saved data found.' };
  if (lastSaveText) {
    return {
      tone: 'bad',
      text: `Data saved on ${lastSaveText} has gone, so the phone cleared this app's storage. Please tell Claude this happened.`,
    };
  }
  return {
    tone: 'neutral',
    text: seenBefore ? 'Nothing has been saved yet.' : 'First time opened here. Nothing has been saved yet.',
  };
}
