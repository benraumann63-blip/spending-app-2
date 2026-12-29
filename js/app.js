// Step 1: open a CSV, remember a summary of it, and check the phone.

import { describeCsv } from './core/csvinfo.js';
import { load, save, remove } from './db.js';

const KEY = 'lastFile';
const MAX_BYTES = 10 * 1024 * 1024;

const $ = (id) => document.getElementById(id);

// textContent is used everywhere, so file contents are never run as page code.
function showMessage(text, isError = false) {
  $('message').textContent = text;
  $('message').className = isError ? 'error' : '';
}

function showSaved(file) {
  $('saved').hidden = !file;
  $('nothing-saved').hidden = Boolean(file);
  if (!file) return;
  $('saved-name').textContent = file.name;
  $('saved-bank').textContent = file.bank;
  $('saved-rows').textContent = file.rowCount;
  $('saved-when').textContent = new Date(file.savedAt).toLocaleString('en-GB');
  $('saved-columns').textContent = file.columns.join(', ');
}

async function openFile(event) {
  const input = event.target;
  const file = input.files[0];
  input.value = ''; // lets you choose the same file again
  if (!file) return;

  try {
    if (file.size > MAX_BYTES) throw new Error('That file is over 10 MB, which is too big for a bank export.');
    const summary = describeCsv(await file.text());
    const record = { name: file.name, savedAt: Date.now(), ...summary };
    await save(KEY, record);
    showSaved(record);
    showMessage('Saved on this phone.');
  } catch (error) {
    showMessage(`Nothing saved. ${error.message}`, true);
  }
}

async function forgetFile() {
  try {
    await remove(KEY);
    showSaved(null);
    showMessage('Forgotten.');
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

async function start() {
  $('file-input').addEventListener('change', openFile);
  $('forget').addEventListener('click', forgetFile);
  checkInstalled();
  checkStorage();
  checkOffline();
  try {
    showSaved(await load(KEY));
  } catch (error) {
    showMessage(`Could not read saved data. ${error.message}`, true);
  }
}

start();
