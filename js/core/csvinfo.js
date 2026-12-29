// Looks at a CSV file and says which bank it came from and how many rows it has.
// Takes text in and gives a result back: no screen or database code here.
// (Step 2 replaces the simple splitting below with a full CSV library.)

const BANKS = [
  {
    name: 'Monzo',
    columns: ['transaction id', 'date', 'type', 'name', 'category', 'amount', 'description'],
  },
  {
    name: 'NatWest',
    columns: ['date', 'type', 'description', 'value', 'balance', 'account name', 'account number'],
  },
];

// Splits text into rows. A line break inside "quotes" does not end a row.
function splitRows(text) {
  const rows = [];
  let row = '';
  let inQuotes = false;
  for (const char of text) {
    if (char === '"') inQuotes = !inQuotes;
    if ((char === '\n' || char === '\r') && !inQuotes) {
      if (row.trim()) rows.push(row);
      row = '';
    } else {
      row += char;
    }
  }
  if (inQuotes) throw new Error('A quote mark in this file is never closed, so it may be cut off.');
  if (row.trim()) rows.push(row);
  return rows;
}

// Hides long numbers (such as account numbers) before anything is saved.
function hideLongNumbers(value) {
  return value.replace(/\d[\d -]{4,}\d/g, '••••');
}

export function describeCsv(text) {
  if (text.startsWith('%PDF') || text.startsWith('PK') || text.includes('\u0000')) {
    throw new Error('That is not a CSV file. Export CSV from your bank, not PDF or Excel.');
  }

  const rows = splitRows(text.replace(/^\uFEFF/, ''));
  if (rows.length === 0) throw new Error('That file is empty.');
  if (rows.length === 1) throw new Error('That file has only one line, so there are no transactions.');

  const columns = rows[0].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
  if (columns.length < 2) throw new Error('That file does not look like a CSV (no commas in the first line).');

  const lower = columns.map((c) => c.toLowerCase());
  const bank = BANKS.find((b) => b.columns.every((c) => lower.includes(c)));

  return {
    bank: bank ? bank.name : 'Not recognised',
    // If the bank is unknown, the first line might be real data, so hide numbers.
    columns: bank ? columns : columns.map(hideLongNumbers),
    rowCount: rows.length - 1,
  };
}
