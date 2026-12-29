// Reads a Monzo export.
// Columns: Transaction ID, Date, Time, Type, Name, Emoji, Category, Amount, Currency,
// Local amount, Local currency, Notes and #tags, Address, Receipt, Description,
// Category split, Money Out, Money In.

import { collect } from './common.js';
import { parsePence } from '../core/money.js';
import { parseBankDate } from '../core/dates.js';

export function parseMonzo(rows) {
  let disagree = 0;

  const transactions = collect(rows, (cell) => {
    const bankTxId = cell('transaction id');
    if (!bankTxId) throw new Error('there is no Transaction ID');

    const date = parseBankDate(cell('date'));
    const amountPence = parsePence(cell('amount')); // always in pounds (the account currency)

    // "Money Out" and "Money In" repeat the amount, so they are only a cross-check.
    for (const column of ['money out', 'money in']) {
      const value = cell(column);
      if (!value) continue;
      try {
        if (Math.abs(parsePence(value)) !== Math.abs(amountPence)) disagree++;
      } catch {
        disagree++;
      }
    }

    const type = cell('type');
    const name = cell('name');
    const description = cell('description');
    return {
      source: 'monzo',
      account: 'Monzo',
      date,
      amountPence,
      rawDescription: description || name,
      merchant: name || description || 'Unknown',
      bankType: type,
      bankCategory: cell('category') || null,
      bankTxId,
      // Moving money into or out of a Pot is saving, not spending.
      transferKind: /\bpot\b/i.test(type) ? 'pot' : null,
    };
  });

  const warnings = disagree
    ? [`${disagree} Money In / Money Out figure(s) differ from Amount. The Amount column was used.`]
    : [];
  return { transactions, warnings, ownNameHints: [] };
}
