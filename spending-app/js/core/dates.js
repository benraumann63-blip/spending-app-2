// Date helpers. Dates are stored as "YYYY-MM-DD" text and months as "YYYY-MM".
// Everything works in UTC so clock changes (BST) can never move a date.

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];
const SHORT_NAMES = MONTH_NAMES.map((name) => name.slice(0, 3).toLowerCase());
const DAY = 86400000;

const pad = (n, size = 2) => String(n).padStart(size, '0');

// Builds "YYYY-MM-DD" and refuses dates that do not exist (such as 31 February).
export function makeDate(year, month, day) {
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    throw new Error(`${day}/${month}/${year} is not a real date`);
  }
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

// Reads the date styles used by Monzo ("03/12/2026") and NatWest ("13 Dec 2026").
// Slash dates are UK style: day first.
export function parseBankDate(text) {
  const s = String(text ?? '').trim();
  let m;
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) return makeDate(+m[3], +m[2], +m[1]);
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2})$/))) return makeDate(2000 + +m[3], +m[2], +m[1]);
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/))) return makeDate(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{1,2})[ -]([A-Za-z]{3,9})[ -](\d{4})$/))) {
    const month = SHORT_NAMES.indexOf(m[2].slice(0, 3).toLowerCase());
    if (month >= 0) return makeDate(+m[3], month + 1, +m[1]);
  }
  throw new Error(`"${s}" is not a date I understand`);
}

export function isISODate(text) {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  try {
    makeDate(+text.slice(0, 4), +text.slice(5, 7), +text.slice(8, 10));
    return true;
  } catch {
    return false;
  }
}

const toUTC = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
const fromUTC = (ms) => {
  const d = new Date(ms);
  return makeDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
};

export const daysBetween = (a, b) => Math.round((toUTC(b) - toUTC(a)) / DAY);
export const addDays = (iso, n) => fromUTC(toUTC(iso) + n * DAY);

export const monthOf = (iso) => iso.slice(0, 7);
export const monthStart = (month) => `${month}-01`;

export function monthEnd(month) {
  const [y, m] = month.split('-').map(Number);
  return makeDate(y, m, new Date(Date.UTC(y, m, 0)).getUTCDate());
}

// addMonths("2026-11", 3) -> "2027-02"
export function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${pad(Math.floor(total / 12), 4)}-${pad((total % 12) + 1)}`;
}

// Adds months to a date, keeping the day where possible (31 Jan + 1 month = 28 Feb).
export function addMonthsToDate(iso, n) {
  const target = addMonths(iso.slice(0, 7), n);
  const lastDay = Number(monthEnd(target).slice(8, 10));
  return `${target}-${pad(Math.min(Number(iso.slice(8, 10)), lastDay))}`;
}

// Every month from one to another, inclusive.
export function monthsInRange(from, to) {
  const list = [];
  for (let m = from; m <= to; m = addMonths(m, 1)) list.push(m);
  return list;
}

export function monthLabel(month) {
  const [y, m] = month.split('-').map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

export function formatDate(iso) {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

// Today's date on the phone's own clock.
export function todayISO() {
  const d = new Date();
  return makeDate(d.getFullYear(), d.getMonth() + 1, d.getDate());
}
