// Turns messy bank text into something we can compare and group.

// Lower case, letters and numbers only, single spaces: "M&S Simply-Food" -> "m s simply food".
export function normalise(text) {
  return String(text ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

// Used to group payments from the same shop. Store numbers (3+ digits) are dropped,
// so "ALDI 1234" and "ALDI 5678" count as one merchant.
export function merchantKey(merchant) {
  return normalise(merchant)
    .split(' ')
    .filter((word) => word && !/^\d{3,}$/.test(word))
    .join(' ');
}

// NatWest puts everything in one text field, split by commas, for example:
//   willie boys, Chilli squid , VIA MOBILE - LVP , FP 23/05/23 10 , 15316005687198000N
// The payee is normally the first part that is not a code, date or channel name.
// The full text is always kept as well, so a poor guess here never loses anything.
const JUNK_PARTS = [
  /^via\s/i, // "VIA MOBILE - LVP"
  /^fp\s*\d/i, // "FP 23/05/23 10"
  /^\d{1,2}[a-z]{3}\d{2,4}\b/i, // "12DEC26 ..."
  /^[\d\s\-/]+$/, // only digits, spaces, dashes
  /^[a-z]?\d{6,}[a-z]?$/i, // reference numbers
  /^(cd|dd|d\/d|bgc|bac|dpd|tfr|pos|atm|so|s\/o|fpi|fpo|chg)$/i, // payment type codes
  /^(gb|gbr|uk)$/i, // country codes
  /^ref(erence)?\b/i,
  /^on \d/i,
];

export function cleanNatWestMerchant(description) {
  const parts = String(description ?? '')
    .split(',')
    .map((part) => part.trim().replace(/^'+/, '').replace(/\s+/g, ' '))
    .filter(Boolean);
  const chosen = parts.find((part) => !JUNK_PARTS.some((rule) => rule.test(part))) ?? parts[0] ?? '';
  return chosen.replace(/\s+#?\d{2,}$/, '').trim().slice(0, 40) || 'Unknown';
}
