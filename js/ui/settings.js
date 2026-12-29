// Settings: import, backup, limits, accounts, rules, storage check, delete.

import { h, card, note, button, field, openDialog, confirmDialog, act, toast } from './dom.js';
import { data, status, updateSettings, deleteImport, deleteRule, restoreBackup, deleteEverything } from '../store.js';
import { importFile, saveBackup } from './importflow.js';
import { readDiag } from '../diag.js';
import { formatPounds, parsePence } from '../core/money.js';
import { formatDate, isISODate } from '../core/dates.js';

export const VERSION = '1.0.0';

// Filled in by app.js once the phone has answered.
export const phone = { installed: false, protected: 'Checking…', offline: 'Checking…' };

function filePicker(id, label, accept, onFile, kind = '') {
  const input = h('input', {
    id, type: 'file', accept,
    onchange: () => {
      const file = input.files[0];
      input.value = ''; // lets you choose the same file again
      if (file) onFile(file);
    },
  });
  return h('label', { class: `button ${kind}` }, label, input);
}

async function restore(file) {
  let backup;
  try {
    backup = JSON.parse(await file.text());
  } catch {
    toast('That is not a backup file.', true);
    return;
  }
  const sure = await confirmDialog('Restore backup?',
    'Everything in the app now will be replaced by what is in this file.', 'Replace my data', 'danger');
  if (sure) await act(() => restoreBackup(backup), 'Backup restored.');
}

function moneyField(label, key) {
  const pence = data.settings[key];
  return field(label, h('input', {
    type: 'text', inputmode: 'decimal', value: pence ? (pence / 100).toFixed(2) : '',
    onchange: (event) => {
      const text = event.target.value.trim();
      act(() => updateSettings({ [key]: text ? Math.abs(parsePence(text)) : 0 }), 'Saved.');
    },
  }));
}

function accounts() {
  const all = [...new Set(data.imports.flatMap((i) => i.coverage.map((c) => c.account)))];
  return all.map((account) => {
    const box = h('input', {
      type: 'checkbox',
      checked: !data.settings.ignoredAccounts.includes(account),
      onchange: () => {
        const others = data.settings.ignoredAccounts.filter((a) => a !== account);
        act(() => updateSettings({ ignoredAccounts: box.checked ? others : [...others, account] }), 'Saved.');
      },
    });
    return h('label', { class: 'check' }, box, h('span', {}, account));
  });
}

async function wipe() {
  const sure = await openDialog('Delete everything?', (close) => {
    const word = h('input', { type: 'text', autocapitalize: 'characters' });
    return [
      h('p', {}, 'This removes every payment, rule and setting from this phone. Only a backup file can bring them back.'),
      field('Type DELETE to confirm', word),
      button('Delete everything', () => {
        if (word.value.trim() !== 'DELETE') toast('Nothing was deleted.', true);
        close(word.value.trim() === 'DELETE');
      }, 'danger'),
      button('Cancel', () => close(false), 'secondary'),
    ];
  });
  if (sure) await act(deleteEverything, 'Everything was deleted.');
}

function storageCheck() {
  const diag = readDiag();
  const rows = [
    ['Database read', status.state === 'ok' ? `OK (${status.ms} ms)` : status.error || 'Checking…'],
    ['Payments stored', String(data.transactions.length)],
    ['Second copy', !data.transactions.length ? 'Nothing to copy' : status.copyOk ? 'Kept' : 'Too big to keep'],
    ['Times opened', String(diag.launches ?? 'Not available')],
    ['Opened from Home Screen', phone.installed ? 'Yes' : 'No'],
    ['Storage protected', phone.protected],
    ['Ready to work offline', phone.offline],
  ];
  return card('Storage check', h('dl', {}, rows.map(([a, b]) => [h('dt', {}, a), h('dd', {}, b)])));
}

export function renderSettings() {
  const { settings, imports, rules } = data;
  return [
    card('Import a bank file',
      note('CSV from Monzo (app) or NatWest (website). The file is read on this phone and never uploaded.'),
      filePicker('file-input', 'Choose CSV', '.csv,.txt,text/csv,text/plain', importFile)),
    imports.length > 0 && card('Imported files',
      h('ul', { class: 'plain' }, [...imports].sort((a, b) => b.importedAt.localeCompare(a.importedAt)).map((item) =>
        h('li', { class: 'entry' },
          h('p', { class: 'wrap' }, `${item.bank}: ${formatDate(item.coverage[0].from)} to ${formatDate(item.coverage[0].to)}, ${item.added} added`),
          button('Remove', async () => {
            const sure = await confirmDialog('Remove this import?',
              `The ${item.added} payment(s) it added will be deleted.`, 'Remove', 'danger');
            if (sure) await act(() => deleteImport(item.id), 'Removed.');
          }, 'small secondary'))))),
    card('Backup',
      note(settings.lastBackupAt ? `Last backup ${formatDate(settings.lastBackupAt)}.` : 'No backup made yet.'),
      note('A backup holds your spending history, so keep it somewhere private.'),
      button('Save a backup', saveBackup),
      filePicker('restore-input', 'Restore from a backup', '.json,application/json', restore, 'secondary')),
    card('Goals and limits',
      moneyField('Savings target per month (£)', 'savingsTargetPence'),
      moneyField('Warn if delivery in a month is over (£)', 'deliveryLimitPence'),
      note(`Delivery limit now: ${formatPounds(settings.deliveryLimitPence)}.`),
      field('Count savings from', h('input', {
        type: 'date', value: settings.trackingStartDate ?? '',
        onchange: (event) => {
          const value = isISODate(event.target.value) ? event.target.value : null;
          act(() => updateSettings({ trackingStartDate: value }), 'Saved.');
        },
      })),
      note('Months before this date are your baseline.')),
    card('My accounts',
      field('My names as banks write them (comma between)', h('input', {
        type: 'text', value: settings.ownNames.join(', '),
        onchange: (event) => act(() => updateSettings({
          ownNames: event.target.value.split(',').map((n) => n.trim()).filter(Boolean),
        }), 'Saved.'),
      })),
      note('Used to spot transfers to yourself.'),
      imports.length > 0 && [h('p', {}, 'Accounts that must cover a month before it counts as complete:'), accounts()]),
    rules.length > 0 && card('My category rules',
      h('ul', { class: 'plain' }, rules.map((rule) => h('li', { class: 'entry' },
        h('p', {}, `"${rule.matchText}" is ${rule.category}`),
        button('Delete', () => act(() => deleteRule(rule.id), 'Rule deleted.'), 'small secondary'))))),
    storageCheck(),
    button('Delete everything', wipe, 'danger'),
    h('p', { class: 'muted version' }, `Version ${VERSION}`),
  ];
}
