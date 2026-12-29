// Starts the app and switches between screens.

import { h, card, note, button } from './ui/dom.js';
import { data, status, load, onChange } from './store.js';
import { recordLaunch } from './diag.js';
import { renderHome } from './ui/home.js';
import { renderSubscriptions } from './ui/subscriptions.js';
import { renderTransactions } from './ui/transactions.js';
import { renderSettings, phone } from './ui/settings.js';

const SCREENS = {
  home: ['Spending', renderHome],
  subscriptions: ['Subscriptions', renderSubscriptions],
  transactions: ['Transactions', renderTransactions],
  settings: ['Settings', renderSettings],
};
let current = 'home';

const view = document.getElementById('view');

// Messages about the phone's storage, shown above every screen.
function banners() {
  if (status.restored) {
    return [h('p', { class: 'card warning' }, 'The database was empty, so your data was put back from the second copy. Save a backup now.')];
  }
  if (status.lost) {
    return [h('p', { class: 'card warning' },
      `Data saved on ${new Date(status.lost).toLocaleString('en-GB')} has gone, so the phone cleared this app. Restore your backup in Settings.`)];
  }
  return [];
}

function render() {
  const [title, screen] = SCREENS[current];
  document.getElementById('title').textContent = title;
  for (const tab of document.querySelectorAll('[data-screen]')) {
    tab.setAttribute('aria-current', tab.dataset.screen === current ? 'page' : 'false');
  }
  let content;
  if (status.state === 'loading') content = [note('Loading your data…')];
  else if (status.state === 'failed') {
    content = [card('Your data could not be read',
      h('p', {}, 'It is probably still there. Close the app completely and open it again, or try now.'),
      note(status.error),
      button('Try again', load))];
  } else content = [...banners(), ...screen(go)];
  view.replaceChildren(...content.flat(3).filter(Boolean));
}

function go(name) {
  current = name;
  render();
  window.scrollTo(0, 0);
}

function checkPhone() {
  phone.installed = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  document.getElementById('install-hint').hidden = phone.installed || data.transactions.length > 0;

  // Ask the phone not to clear the app's data.
  (async () => {
    try {
      const granted = (await navigator.storage.persisted()) || (await navigator.storage.persist());
      phone.protected = granted ? 'Yes' : 'Not guaranteed';
    } catch {
      phone.protected = 'Could not check';
    }
    if (current === 'settings') render();
  })();

  // Save the app's own files so it opens without internet.
  (async () => {
    try {
      await navigator.serviceWorker.register('sw.js');
      await navigator.serviceWorker.ready;
      phone.offline = 'Yes';
    } catch {
      phone.offline = 'No';
    }
    if (current === 'settings') render();
  })();
}

async function start() {
  document.getElementById('not-started').remove(); // the code is running
  recordLaunch();
  for (const tab of document.querySelectorAll('[data-screen]')) {
    tab.addEventListener('click', () => go(tab.dataset.screen));
  }
  onChange(render);
  // Check again when you switch back: this is when iPhones drop the database connection.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !document.querySelector('dialog')) load();
  });
  await load();
  checkPhone();
}

start();
