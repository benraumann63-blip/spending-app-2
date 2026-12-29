// Step 1 (version 0.2.0): open a CSV, remember a summary of it, and check the phone.
// This version also checks that the phone really keeps the data, and says so if it does not.

import { describeCsv } from './core/csvinfo.js';
import { load, save, remove } from './db.js';
import {
  recordLaunch, recordSave, recordForget, readDiag, readMirror, writeMirror, explainStorage,
} from './diag.js';

const KEY = 'lastFile';
const MAX_BYTES = 10 * 1024 * 1024;
const WAIT_MS = 5000; // how long to wait for the phone's database before saying so

const $ = (id) => document.getElementById(id);
const launch = recordLaunch();
let refreshing = false;

// Gives up waiting after a while, so a stuck database can never leave the page blank.
function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

const when = (value) => (value ? new Date(value).toLocaleString('en-GB') : 'Never');

// textContent is used everywhere, so file contents are never run as page code.
function showMessage(text, isError = false) {
  $('message').textContent = text;
  $('message').className = isError ? 'error' : '';
}

function showSaved(file, emptyText = 'Nothing yet.') {
  $('saved').hidden = !file;
  $('nothing-saved').hidden = Boolean(file);
  $('nothing-saved').textContent = emptyText;
  if (!file) return;
  $('saved-name').textContent = file.name;
  $('saved-bank').textContent = file.bank;
  $('saved-rows').textContent = file.rowCount;
  $('saved-when').textContent = new Date(file.savedAt).toLocaleString('en-GB');
  $('saved-columns').textContent = file.columns.join(', ');
}

// Fills in the "Storage check" card.
function showDiagnosis(result) {
  $('diag-launches').textContent = launch.storageOk ? launch.launches : 'Not available';
  $('diag-first').textContent = launch.storageOk ? when(launch.firstOpen) : 'Not available';
  const lastSave = readDiag()?.lastSaveAt ?? null;
  $('diag-save').textContent = when(lastSave);

  const readText = {
    ok: `OK (${result.ms} ms)`,
    timeout: 'No answer in time',
    error: `Error: ${result.errorName || 'unknown'}`,
  }[result.readState];
  $('diag-read').textContent = readText;

  const verdict = explainStorage({
    readState: result.readState,
    hadRecord: result.hadRecord,
    restored: result.restored,
    lastSaveText: lastSave ? when(lastSave) : null,
    seenBefore: launch.seenBefore,
  });
  $('diag-verdict').textContent = verdict.text;
  $('diag-verdict').className = `verdict ${verdict.tone}`;
  $('retry').hidden = result.readState === 'ok';
}

// Reads the saved file from the database. If the database is empty but the second
// copy exists, the copy is put back.
async function refreshSaved() {
  if (refreshing) return;
  refreshing = true;
  const started = performance.now();
  $('nothing-saved').textContent = 'Checking…';
  try {
    let record = null;
    let restored = false;
    let readState = 'ok';
    let errorName = '';
    try {
      record = (await withTimeout(load(KEY), WAIT_MS)) ?? null;
    } catch (error) {
      readState = error.message === 'timeout' ? 'timeout' : 'error';
      errorName = error.name;
    }
    const ms = Math.round(performance.now() - started);

    if (readState === 'ok' && !record) {
      const copy = readMirror();
      if (copy) {
        record = copy;
        restored = true;
        try {
          await withTimeout(save(KEY, copy), WAIT_MS);
        } catch {
          // the copy is still shown; the next save will try the database again
        }
      }
    }
    if (readState === 'ok' && record) {
      writeMirror(record); // keep the second copy up to date
      if (!readDiag()?.lastSaveAt) recordSave(new Date(record.savedAt).toISOString());
    }

    if (readState === 'ok') showSaved(record);
    else showSaved(null, 'Could not read the saved file. See Storage check below.');
    showDiagnosis({ readState, ms, errorName, hadRecord: Boolean(record) && !restored, restored });
  } finally {
    refreshing = false;
  }
}

async function openFile(event) {
  const input = event.target;
  const file = input.files[0];
  input.value = ''; // lets you choose the same file again
  if (!file) return;

  let record;
  try {
    if (file.size > MAX_BYTES) throw new Error('That file is over 10 MB, which is too big for a bank export.');
    const summary = describeCsv(await file.text());
    record = { name: file.name, savedAt: Date.now(), ...summary };
  } catch (error) {
    showMessage(`Nothing saved. ${error.message}`, true);
    return;
  }

  // The second copy goes first, so a database problem can never lose the file.
  writeMirror(record);
  recordSave(new Date(record.savedAt).toISOString());
  try {
    await withTimeout(save(KEY, record), WAIT_MS);
    const back = await withTimeout(load(KEY), WAIT_MS); // read it back to be sure
    showSaved(record);
    if (back?.savedAt === record.savedAt) {
      showMessage('Saved and checked on this phone.');
    } else {
      showMessage('Saved, but it could not be read back. A second copy is kept.', true);
    }
    showDiagnosis({ readState: 'ok', ms: 0, hadRecord: true });
  } catch (error) {
    showSaved(record);
    showMessage(
      `The phone's database could not save it (${error.name === 'Error' ? error.message : error.name}), but a second copy is kept.`,
      true,
    );
  }
}

async function forgetFile() {
  try {
    await withTimeout(remove(KEY), WAIT_MS);
    recordForget();
    showSaved(null);
    showMessage('Forgotten.');
    showDiagnosis({ readState: 'ok', ms: 0, hadRecord: false });
  } catch (error) {
    showMessage(`Could not delete it. ${error.message}`, true);
  }
}

function checkInstalled() {
  const installed = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  $('check-installed').textContent = installed ? 'Yes' : 'No';
  $('install-hint').hidden = installed;
}

// Asks the phone not to clear the app's data when space runs low.
async function checkStorage() {
  let answer = 'Not supported';
  try {
    if (navigator.storage?.persist) {
      const granted = (await navigator.storage.persisted()) || (await navigator.storage.persist());
      answer = granted ? 'Yes' : 'Not guaranteed';
    }
  } catch {
    answer = 'Could not check';
  }
  $('check-storage').textContent = answer;
}

async function checkOffline() {
  if (!('serviceWorker' in navigator)) {
    $('check-offline').textContent = 'Not supported';
    return;
  }
  try {
    await navigator.serviceWorker.register('sw.js');
    await navigator.serviceWorker.ready; // app files are now saved on the phone
    $('check-offline').textContent = 'Yes';
  } catch {
    $('check-offline').textContent = 'No';
  }
}

function start() {
  $('file-input').addEventListener('change', openFile);
  $('forget').addEventListener('click', forgetFile);
  $('retry').addEventListener('click', refreshSaved);
  // When you switch back to the app, check again: this is when iPhones drop the connection.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refreshSaved();
  });
  checkInstalled();
  checkStorage();
  checkOffline();
  refreshSaved();
}

start();
