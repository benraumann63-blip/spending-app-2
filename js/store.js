// Holds the app's data in memory and saves every change. Screens only talk to this file.

import * as db from './db.js';
import { readDiag, readSafetyCopy, keepSafetyCopy } from './diag.js';
import { todayISO, monthOf, monthStart, addMonths } from './core/dates.js';
import { makeCategoriser } from './core/categorise.js';
import { merchantKey, cleanNatWestMerchant } from './core/merchants.js';
import { planImport } from './core/importer.js';
import { findTransfers, markPair } from './core/transfers.js';
import { detectSubscriptions, attachDecisions, chargedAfterCancel } from './core/subscriptions.js';
import { buildReport } from './core/reports.js';
import { buildAlerts } from './core/alerts.js';
import { DEFAULT_SETTINGS, emptyData, buildBackup, readBackup } from './core/backup.js';

const WAIT_MS = 8000;

export let data = emptyData();
export const status = {
  state: 'loading', // loading | ok | failed
  error: '',
  ms: 0,
  restored: false,
  lost: null, // when data was last saved, if it has since vanished
  copyOk: true,
};

let listener = () => {};
let cache = null;
export const onChange = (fn) => { listener = fn; };

function changed() {
  cache = null;
  listener();
}

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
const hasData = () => data.transactions.length > 0;
const safetyCopy = () => { status.copyOk = keepSafetyCopy(buildBackup(data), hasData()); };

function withTimeout(promise) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('The phone did not answer in time.')), WAIT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Changes are refused until the data has been read, so an unreadable database can
// never be overwritten with an empty one.
function mustBeReady() {
  if (status.state !== 'ok') throw new Error('Your data has not loaded yet, so nothing was changed.');
}

export async function load() {
  const started = performance.now();
  try {
    const found = await withTimeout(db.readAll());
    let next = { ...found, settings: { ...DEFAULT_SETTINGS, ...found.settings } };
    status.restored = false;
    status.lost = null;

    if (next.transactions.length === 0) {
      let copy = null;
      try {
        const saved = readSafetyCopy();
        if (saved) copy = readBackup(saved);
      } catch {
        // a damaged copy is ignored
      }
      if (copy?.transactions.length) {
        await withTimeout(db.replaceAll(copy));
        next = copy;
        status.restored = true;
      } else {
        status.lost = readDiag().lastDataSaveAt ?? null;
      }
    }

    // Shop names are worked out from the bank's text. If a newer version of the app reads
    // that text better, names already stored are corrected here.
    const renamed = next.transactions
      .filter((t) => t.source === 'natwest' && t.merchant !== cleanNatWestMerchant(t.rawDescription))
      .map((t) => ({ ...t, merchant: cleanNatWestMerchant(t.rawDescription) }));
    if (renamed.length) {
      await withTimeout(db.writeChanges({ put: { transactions: renamed } }));
      const byId = new Map(renamed.map((t) => [t.id, t]));
      next = { ...next, transactions: next.transactions.map((t) => byId.get(t.id) ?? t) };
    }

    data = next;
    status.state = 'ok';
    status.error = '';
    if (hasData()) safetyCopy();
  } catch (error) {
    status.state = 'failed';
    status.error = error?.message || error?.name || 'unknown problem';
  }
  status.ms = Math.round(performance.now() - started);
  changed();
}

// Saves first, then updates the screen, so the two never disagree.
async function commit({ put = {}, remove = {}, settings }) {
  mustBeReady();
  await withTimeout(db.writeChanges({ put, remove, settings }));
  for (const name of new Set([...Object.keys(put), ...Object.keys(remove)])) {
    const items = new Map(data[name].map((item) => [item.id, item]));
    for (const item of put[name] ?? []) items.set(item.id, item);
    for (const id of remove[name] ?? []) items.delete(id);
    data = { ...data, [name]: [...items.values()] };
  }
  if (settings) data = { ...data, settings };
  status.lost = null;
  safetyCopy();
  changed();
}

// Everything worked out from the data, calculated once after each change.
export function derived() {
  if (cache) return cache;
  const today = todayISO();
  const { transactions, imports, settings, subscriptions: decisions } = data;
  const byId = new Map(transactions.map((t) => [t.id, t]));
  const ask = findTransfers(transactions, settings.ownNames).ask
    .map((pair) => ({ out: byId.get(pair.outId), into: byId.get(pair.inId) }));
  const subscriptions = attachDecisions(detectSubscriptions(transactions, today), decisions, today);
  const charged = chargedAfterCancel(transactions, decisions);
  const report = buildReport(transactions, imports, settings, today);
  const alerts = buildAlerts({
    transactions, report, subscriptions, charged, askCount: ask.length, settings, today,
  });
  cache = { today, ask, subscriptions, charged, report, alerts };
  return cache;
}

// ---- Importing ----------------------------------------------------------------

export const previewImport = (parsed) => planImport(parsed, data.transactions, data.rules, 'preview');

// Removes own-account pairs that are certain. Returns every transaction that changed.
function autoPair(transactions, ownNames) {
  const byId = new Map(transactions.map((t) => [t.id, t]));
  return findTransfers(transactions, ownNames).auto
    .flatMap((pair) => markPair(byId.get(pair.outId), byId.get(pair.inId)));
}

export async function commitImport(parsed, fileName, range) {
  mustBeReady();
  const importId = newId();
  const { fresh, duplicates } = planImport(parsed, data.transactions, data.rules, importId);
  const settings = { ...data.settings };
  // Savings count from the next whole month (or today, if today is the 1st), so a month
  // that was nearly over when you started is part of the baseline, not a "saving".
  const today = todayISO();
  settings.trackingStartDate ??= today.endsWith('-01') ? today : monthStart(addMonths(monthOf(today), 1));
  settings.ownNames = [...new Set([...settings.ownNames, ...parsed.ownNameHints])];

  const paired = autoPair([...data.transactions, ...fresh], settings.ownNames);
  const transactions = new Map([...fresh, ...paired].map((t) => [t.id, t]));
  const record = {
    id: importId,
    bank: parsed.bank,
    fileName,
    importedAt: new Date().toISOString(),
    coverage: parsed.accounts.map((account) => ({ account, ...range })),
    added: fresh.length,
    skipped: duplicates,
  };
  await commit({ put: { transactions: [...transactions.values()], imports: [record] }, settings });
  return record;
}

export async function deleteImport(importId) {
  const gone = data.transactions.filter((t) => t.importId === importId);
  const goneIds = new Set(gone.map((t) => t.id));
  const categorise = makeCategoriser(data.rules);
  // The other half of a removed transfer goes back to being ordinary.
  const partners = data.transactions
    .filter((t) => !goneIds.has(t.id) && goneIds.has(t.transferPairId))
    .map((t) => recategorise({ ...t, transferPairId: null }, categorise, true));
  await commit({ put: { transactions: partners }, remove: { transactions: [...goneIds], imports: [importId] } });
}

// ---- Transactions -------------------------------------------------------------

function recategorise(tx, categorise, evenManual = false) {
  if (tx.transferPairId || (tx.categorySetBy === 'manual' && !evenManual)) return tx;
  const { category, by } = categorise(tx);
  return category === tx.category && by === tx.categorySetBy ? tx : { ...tx, category, categorySetBy: by };
}

const find = (id) => data.transactions.find((t) => t.id === id);

export async function setCategory(id, category, applyToMerchant) {
  const tx = find(id);
  const changedTx = new Map([[id, { ...tx, category, categorySetBy: 'manual' }]]);
  const put = {};
  const remove = {};
  const match = merchantKey(tx.merchant);
  if (applyToMerchant && match) {
    const rule = { id: newId(), matchText: match, category };
    const replaced = data.rules.filter((r) => r.matchText === match).map((r) => r.id);
    const rules = [...data.rules.filter((r) => r.matchText !== match), rule];
    const categorise = makeCategoriser(rules);
    for (const other of data.transactions) {
      if (other.id === id) continue;
      const next = recategorise(other, categorise);
      if (next !== other) changedTx.set(other.id, next);
    }
    put.rules = [rule];
    remove.rules = replaced;
  }
  put.transactions = [...changedTx.values()];
  await commit({ put, remove });
}

export async function deleteRule(id) {
  const categorise = makeCategoriser(data.rules.filter((r) => r.id !== id));
  const updates = data.transactions.map((t) => recategorise(t, categorise)).filter((t) => t !== find(t.id));
  await commit({ put: { transactions: updates }, remove: { rules: [id] } });
}

export const setExcluded = (id, excluded) => commit({ put: { transactions: [{ ...find(id), excluded }] } });

export const confirmTransfer = (a, b) => commit({ put: { transactions: markPair(a, b) } });

export const rejectTransfer = (a, b) =>
  commit({ put: { transactions: [{ ...a, transferChecked: true }, { ...b, transferChecked: true }] } });

export async function unpair(id) {
  const tx = find(id);
  const categorise = makeCategoriser(data.rules);
  const updates = [tx, find(tx.transferPairId)].filter(Boolean)
    .map((t) => recategorise({ ...t, transferPairId: null, transferChecked: true }, categorise, true));
  await commit({ put: { transactions: updates } });
}

// ---- Subscriptions --------------------------------------------------------------

export async function decide(sub, decision) {
  const record = {
    ...(sub.decision ?? {
      id: newId(), merchantKey: sub.merchantKey, merchant: sub.merchant, manual: false,
    }),
    amountPence: sub.amountPence,
    frequency: sub.frequency,
    status: decision,
    cancelledOn: decision === 'cancel' ? todayISO() : null,
  };
  await commit({ put: { subscriptions: [record] } });
}

export async function addSubscription({ merchant, amountPence, frequency, lastPaidDate }) {
  const record = {
    id: newId(), merchantKey: merchantKey(merchant), merchant, amountPence, frequency, lastPaidDate,
    status: 'keep', cancelledOn: null, manual: true,
  };
  await commit({ put: { subscriptions: [record] } });
}

export const forgetDecision = (id) => commit({ remove: { subscriptions: [id] } });

// ---- Settings and backup ----------------------------------------------------------

export async function updateSettings(changes) {
  const settings = { ...data.settings, ...changes };
  const put = changes.ownNames ? { transactions: autoPair(data.transactions, settings.ownNames) } : {};
  await commit({ put, settings });
}

export const backupText = () => JSON.stringify(buildBackup(data));

async function replaceEverything(next) {
  mustBeReady();
  await withTimeout(db.replaceAll(next));
  data = next;
  status.lost = null;
  status.restored = false;
  safetyCopy();
  changed();
}

export const restoreBackup = (input) => replaceEverything(readBackup(input));
export const deleteEverything = () => replaceEverything(emptyData());
