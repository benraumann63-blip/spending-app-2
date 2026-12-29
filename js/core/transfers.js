// Finds money moved between your own accounts, so it is not counted as spending.

import { daysBetween } from './dates.js';
import { normalise } from './merchants.js';

// Matches names such as "BIBBLE C" against text. Initials are ignored.
function nameMatcher(ownNames) {
  const sets = ownNames
    .map((name) => normalise(name).split(' ').filter((word) => word.length >= 3))
    .filter((words) => words.length);
  return (text) => {
    const found = new Set(text.split(' '));
    return sets.some((words) => words.every((word) => found.has(word)));
  };
}

// Returns pairs of { outId, inId }. "auto" pairs are sure enough to remove;
// "ask" pairs need your answer, so a friend paying you back is never removed by accident.
export function findTransfers(transactions, ownNames, maxDays = 2) {
  const open = transactions.filter((t) => !t.excluded && !t.transferPairId && !t.transferChecked
    && !t.transferKind && t.categorySetBy !== 'manual');

  const incoming = new Map();
  for (const t of open) {
    if (t.amountPence <= 0) continue;
    if (!incoming.has(t.amountPence)) incoming.set(t.amountPence, []);
    incoming.get(t.amountPence).push(t);
  }

  const candidates = [];
  for (const out of open) {
    if (out.amountPence >= 0) continue;
    for (const into of incoming.get(-out.amountPence) ?? []) {
      if (into.account === out.account) continue;
      const gap = Math.abs(daysBetween(out.date, into.date));
      if (gap <= maxDays) candidates.push({ out, into, gap });
    }
  }
  candidates.sort((a, b) => a.gap - b.gap || a.out.id.localeCompare(b.out.id) || a.into.id.localeCompare(b.into.id));

  const mentionsMe = nameMatcher(ownNames);
  const looksOwn = (t) => {
    const text = normalise(`${t.merchant} ${t.rawDescription}`);
    const otherBank = t.source === 'natwest' ? 'monzo' : 'natwest';
    return mentionsMe(text) || text.split(' ').includes(otherBank);
  };

  const used = new Set();
  const auto = [];
  const ask = [];
  for (const { out, into } of candidates) {
    if (used.has(out.id) || used.has(into.id)) continue;
    used.add(out.id).add(into.id);
    (looksOwn(out) || looksOwn(into) ? auto : ask).push({ outId: out.id, inId: into.id });
  }
  return { auto, ask };
}

// Returns the two transactions marked as one transfer.
export function markPair(a, b) {
  const mark = (t, other) => ({ ...t, transferPairId: other.id, category: 'Transfer', categorySetBy: 'transfer' });
  return [mark(a, b), mark(b, a)];
}
