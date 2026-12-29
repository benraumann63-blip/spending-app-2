// Reads a NatWest export (the website's "download transactions" file).
// Columns: Date, Type, Description, Value, Balance, Account Name, Account Number.
// One file can hold more than one account, so every row keeps its own account.
// Only the last 4 digits of the account number are ever kept.

import { collect } from './common.js';
import { parsePence } from '../core/money.js';
import { parseBankDate } from '../core/dates.js';
import { cleanNatWestMerchant } from '../core/merchants.js';

export function parseNatWest(rows) {
  const names = new Set();

  const transactions = collect(rows, (cell) => {
    const description = cell('description');
    const digits = cell('account number').replace(/\D/g, '');
    if (cell('account name')) names.add(cell('account name'));

    return {
      source: 'natwest',
      account: `NatWest …${digits.slice(-4) || '????'}`,
      date: parseBankDate(cell('date')),
      amountPence: parsePence(cell('value')),
      rawDescription: description,
      merchant: cleanNatWestMerchant(description),
      bankType: cell('type'),
      bankCategory: null,
      bankTxId: null,
      // "ROUND UP TO 7412" moves spare change to savings: not spending.
      transferKind: /^'?\s*round\s*up\b/i.test(description) ? 'saving' : null,
    };
  });

  return { transactions, warnings: [], ownNameHints: [...names] };
}
