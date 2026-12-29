// Money helpers. Money is always whole pence: £12.50 is 1250. Money out is negative.
// Using whole pence avoids the rounding errors that decimals cause.

// Turns "-7.40", "£1,234.56" or "(5.00)" into pence. Throws if it is not an amount.
export function parsePence(text) {
  let s = String(text ?? '').trim().replace(/[−–]/g, '-');
  if (s === '') throw new Error('the amount is empty');
  let negative = false;
  if (s.startsWith('(') && s.endsWith(')')) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/[£\s,]/g, '');
  if (s.startsWith('-')) {
    negative = !negative;
    s = s.slice(1);
  } else if (s.startsWith('+')) {
    s = s.slice(1);
  }
  if (!/^(\d+(\.\d{1,2})?|\.\d{1,2})$/.test(s)) {
    throw new Error(`"${String(text).trim()}" is not an amount`);
  }
  const [pounds, fraction = ''] = s.split('.');
  const pence = Number(pounds || '0') * 100 + Number(fraction.padEnd(2, '0'));
  return negative && pence !== 0 ? -pence : pence;
}

// 123456 -> "£1,234.56". Negative amounts get a minus sign.
export function formatPounds(pence, { signed = false } = {}) {
  const abs = Math.abs(pence);
  const pounds = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const text = `£${pounds}.${String(abs % 100).padStart(2, '0')}`;
  if (pence < 0) return `-${text}`;
  return signed && pence > 0 ? `+${text}` : text;
}
