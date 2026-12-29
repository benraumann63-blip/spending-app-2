// Importing a CSV (with a check screen first), and saving a backup file.

import { h, button, field, note, openDialog, act, toast } from './dom.js';
import { previewImport, commitImport, backupText, updateSettings } from '../store.js';
import { parseBankFile } from '../parsers/index.js';
import { suggestCoverage } from '../core/importer.js';
import { formatPounds } from '../core/money.js';
import { formatDate, todayISO } from '../core/dates.js';

const MAX_BYTES = 10 * 1024 * 1024;

// Opens the share sheet on a phone ("Save to Files"), or downloads on a computer.
export async function saveBackup() {
  const name = `spending-backup-${todayISO()}.json`;
  const file = new File([backupText()], name, { type: 'application/json' });
  try {
    if (navigator.maxTouchPoints > 0 && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] });
    } else {
      const link = h('a', { href: URL.createObjectURL(file), download: name });
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    }
  } catch (error) {
    if (error.name !== 'AbortError') toast(`Could not save the backup. ${error.message}`, true);
    return;
  }
  await act(() => updateSettings({ lastBackupAt: todayISO() }), 'Backup made. Check it is in the Files app.');
}

function done(record) {
  return openDialog('Imported', (close) => [
    h('p', {}, `${record.added} new payment(s) added, ${record.skipped} already there.`),
    note('Save a backup now, in case the phone clears the app. Afterwards you can delete the bank CSV from your phone.'),
    button('Save a backup', () => { saveBackup(); close(); }),
    button('Not now', () => close(), 'secondary'),
  ]);
}

export async function importFile(file) {
  let parsed;
  try {
    if (file.size > MAX_BYTES) throw new Error('That file is over 10 MB, which is too big for a bank export.');
    parsed = parseBankFile(await file.text());
  } catch (error) {
    toast(`Nothing imported. ${error.message}`, true);
    return;
  }

  const plan = previewImport(parsed);
  const suggested = suggestCoverage(parsed, todayISO());

  await openDialog(`${parsed.bank} file`, (close) => {
    const from = h('input', { type: 'date', value: suggested.from });
    const to = h('input', { type: 'date', value: suggested.to });
    const confirm = async () => {
      const range = { from: from.value, to: to.value };
      if (!range.from || !range.to || range.from > parsed.coversFrom || range.to < parsed.coversTo) {
        range.from = suggested.from;
        range.to = suggested.to;
        close();
        toast(`The dates must include ${formatDate(parsed.coversFrom)} to ${formatDate(parsed.coversTo)}. Nothing was imported.`, true);
        return;
      }
      close();
      let record;
      if (await act(async () => { record = await commitImport(parsed, file.name, range); })) done(record);
    };
    return [
      h('p', {}, `${parsed.transactions.length} rows: ${plan.fresh.length} new, ${plan.duplicates} already imported.`),
      note(`Accounts: ${parsed.accounts.join(', ')}`),
      parsed.warnings.map((w) => h('p', { class: 'error' }, w)),
      plan.possibleDuplicates.length > 0 && h('div', {},
        h('p', { class: 'error' }, `${plan.possibleDuplicates.length} new row(s) look like ones already stored, with a different description. If they are the same payment, ignore one in Transactions.`),
        plan.possibleDuplicates.slice(0, 3).map((t) => note(`${formatDate(t.date)} ${formatPounds(t.amountPence)} ${t.merchant}`))),
      h('p', {}, 'Which dates did you export? Set "From" to the 1st if you chose a whole month.'),
      field('From', from),
      field('To', to),
      button('Import', confirm),
      button('Cancel', () => close(), 'secondary'),
    ];
  });
}
