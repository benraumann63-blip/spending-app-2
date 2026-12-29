// Works out which bank a CSV came from (by its column headings, never the file name)
// and reads it into one common transaction format.

import { parseCsv } from './csv.js';
import { parseMonzo } from './monzo.js';
import { parseNatWest } from './natwest.js';
import { ImportError } from './common.js';

export { ImportError };

const BANKS = [
  { name: 'Monzo', needs: ['transaction id', 'date', 'name', 'amount'], read: parseMonzo },
  {
    name: 'NatWest',
    needs: ['date', 'type', 'description', 'value', 'balance', 'account name', 'account number'],
    read: parseNatWest,
  },
];

export function parseBankFile(text) {
  if (text.startsWith('%PDF') || text.startsWith('PK') || text.includes('\u0000')) {
    throw new ImportError('That is not a CSV file. Export CSV from your bank, not PDF or Excel.');
  }

  let rows;
  try {
    rows = parseCsv(text);
  } catch (error) {
    throw new ImportError(error.message);
  }
  if (rows.length === 0) throw new ImportError('That file is empty.');

  const headings = rows[0].map((cell) => cell.trim().toLowerCase());
  const bank = BANKS.find((b) => b.needs.every((name) => headings.includes(name)));
  if (!bank) {
    // Only show headings without digits, in case the first line is really a transaction.
    const shown = rows[0].filter((cell) => cell.trim() && !/\d/.test(cell)).slice(0, 8).join(', ');
    throw new ImportError(
      `I do not recognise this file. It needs the Monzo or NatWest column headings.${shown ? ` Headings found: ${shown}.` : ''}`,
    );
  }
  if (rows.length === 1) throw new ImportError('That file has headings but no transactions.');

  const result = bank.read(rows);
  const dates = result.transactions.map((t) => t.date).sort();
  return {
    bank: bank.name,
    ...result,
    accounts: [...new Set(result.transactions.map((t) => t.account))],
    coversFrom: dates[0],
    coversTo: dates[dates.length - 1],
  };
}
