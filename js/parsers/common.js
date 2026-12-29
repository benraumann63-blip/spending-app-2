// Small tools shared by the bank readers.

// A problem with a file, written so it can be shown to the user as it is.
export class ImportError extends Error {}

// Returns a function that gets a cell from one row by its column heading ("" if missing).
export function cellReader(headings, row) {
  const names = headings.map((heading) => heading.trim().toLowerCase());
  return (name) => (row[names.indexOf(name)] ?? '').trim();
}

// Reads every row. If any row fails, nothing is returned and the error says which rows.
// Only the row number and reason are shown, never the contents of the row.
export function collect(rows, readRow) {
  const headings = rows[0];
  const out = [];
  const problems = [];
  rows.slice(1).forEach((row, i) => {
    try {
      out.push(readRow(cellReader(headings, row)));
    } catch (error) {
      problems.push(`Row ${i + 1}: ${error.message}.`);
    }
  });
  if (problems.length > 0) {
    const more = problems.length > 3 ? ` (and ${problems.length - 3} more)` : '';
    throw new ImportError(
      `Nothing was imported because ${problems.length} row(s) could not be read. ${problems.slice(0, 3).join(' ')}${more}`,
    );
  }
  return out;
}
