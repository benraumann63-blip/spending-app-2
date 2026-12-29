// Decides which rows in a file are new, without saving anything.

import { monthOf, monthEnd } from './dates.js';
import { makeCategoriser } from './categorise.js';

// Every transaction gets an id that is the same each time the same row is imported.
// Monzo rows have a real Transaction ID. NatWest rows do not, so the id is built from
// account, date, amount, description and "which one of these it is" (two identical
// coffees on one day stay as two).
export function assignIds(transactions) {
  const seen = new Map();
  for (const tx of transactions) {
    if (tx.bankTxId) {
      tx.id = `${tx.source}|${tx.bankTxId}`;
      continue;
    }
    const description = tx.rawDescription.toLowerCase().replace(/\s+/g, ' ').trim();
    const base = [tx.source, tx.account, tx.date, tx.amountPence, description].join('|');
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    tx.id = `${base}|${count}`;
  }
  return transactions;
}

export function planImport(parsed, existing, userRules, importId) {
  const rows = assignIds(parsed.transactions.map((tx) => ({ ...tx })));
  const categorise = makeCategoriser(userRules);
  const known = new Set(existing.map((tx) => tx.id));
  const fresh = [];
  let duplicates = 0;

  for (const tx of rows) {
    if (known.has(tx.id)) {
      duplicates++;
      continue;
    }
    known.add(tx.id);
    const { category, by } = categorise(tx);
    fresh.push({
      ...tx, category, categorySetBy: by, transferPairId: null, transferChecked: false, excluded: false, importId,
    });
  }

  // NatWest descriptions can change while a payment is pending. Point out new rows that
  // share account, date and amount with a stored row, so they can be checked.
  const looseKey = (tx) => `${tx.account}|${tx.date}|${tx.amountPence}`;
  const fileIds = new Set(rows.map((tx) => tx.id));
  const stored = new Set(existing.filter((tx) => !tx.bankTxId && !fileIds.has(tx.id)).map(looseKey));
  const possibleDuplicates = fresh.filter((tx) => !tx.bankTxId && stored.has(looseKey(tx)));

  return { fresh, duplicates, possibleDuplicates };
}

// A starting guess for the dates a file covers. A file whose last row is in an earlier
// month probably covers all of that month; otherwise it was probably exported today.
export function suggestCoverage(parsed, today) {
  const lastMonth = monthOf(parsed.coversTo);
  let to = parsed.coversTo;
  if (lastMonth < monthOf(today)) to = monthEnd(lastMonth);
  else if (today > to) to = today;
  return { from: parsed.coversFrom, to };
}
