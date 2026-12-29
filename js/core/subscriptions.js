// Finds repeating payments. Nothing counts as a subscription until you confirm it.

import { daysBetween, addDays, addMonthsToDate } from './dates.js';
import { merchantKey } from './merchants.js';

export const FREQUENCIES = {
  weekly: { label: 'Weekly', low: 6, high: 8, needs: 4, perYear: 52, grace: 5, canMiss: true },
  fourweekly: { label: 'Every 4 weeks', low: 27, high: 29, needs: 3, perYear: 13, grace: 10, canMiss: true },
  monthly: { label: 'Monthly', low: 26, high: 35, needs: 3, perYear: 12, grace: 10, canMiss: true },
  yearly: { label: 'Yearly', low: 350, high: 380, needs: 2, perYear: 1, grace: 30, canMiss: false },
};

// Everyday shopping repeats too, so these categories are not suggested.
const NOT_SUGGESTED = new Set(['Groceries', 'Delivery', 'Takeaway', 'Transport', 'Shopping', 'Income', 'Transfer']);

// "The same price" means within 15% or £1.50, to allow for price rises.
export const amountsMatch = (a, b) => Math.abs(a - b) <= Math.max(150, Math.round(0.15 * Math.max(a, b)));

function nextDate(frequency, last) {
  if (frequency === 'weekly') return addDays(last, 7);
  if (frequency === 'fourweekly') return addDays(last, 28);
  return addMonthsToDate(last, frequency === 'yearly' ? 12 : 1);
}

// Do all the gaps between payments suit this frequency? One missed payment is allowed.
function fits(rule, gaps) {
  let missed = 0;
  return gaps.every((gap) => {
    if (gap >= rule.low && gap <= rule.high) return true;
    if (rule.canMiss && gap >= 2 * rule.low && gap <= 2 * rule.high) return ++missed <= 1;
    return false;
  });
}

function money(frequency, amountPence) {
  const yearlyPence = amountPence * FREQUENCIES[frequency].perYear;
  return { amountPence, yearlyPence, monthlyPence: Math.round(yearlyPence / 12) };
}

const stateFor = (frequency, nextExpected, today) =>
  (today > addDays(nextExpected, FREQUENCIES[frequency].grace) ? 'lapsed' : 'active');

function describe(key, payments, today) {
  const gaps = payments.slice(1).map((p, i) => daysBetween(payments[i].date, p.date));
  let frequency = null;
  let possible = false;
  for (const [name, rule] of Object.entries(FREQUENCIES)) {
    if (!gaps.length || !fits(rule, gaps)) continue;
    if (payments.length >= rule.needs) frequency = name;
    else if (name === 'monthly' && payments.length === 2) {
      frequency = name;
      possible = true;
    }
    if (frequency) break;
  }
  if (!frequency) return null;

  const latest = payments[payments.length - 1];
  const previous = payments[payments.length - 2];
  const rose = latest.amount - previous.amount >= Math.max(5, previous.amount * 0.02);
  const nextExpected = nextDate(frequency, latest.date);
  return {
    id: `${key}|${frequency}|${payments[0].date}|${payments[0].amount}`,
    merchantKey: key,
    merchant: latest.merchant,
    frequency,
    possible,
    ...money(frequency, latest.amount),
    amounts: [...new Set(payments.map((p) => p.amount))],
    lastDate: latest.date,
    count: payments.length,
    nextExpected,
    priceRise: rose ? { from: previous.amount, to: latest.amount, date: latest.date } : null,
    state: stateFor(frequency, nextExpected, today),
  };
}

export function detectSubscriptions(transactions, today) {
  const groups = new Map();
  for (const t of transactions) {
    if (t.excluded || t.transferPairId || t.transferKind || t.amountPence >= 0 || NOT_SUGGESTED.has(t.category)) continue;
    const key = merchantKey(t.merchant);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ date: t.date, amount: -t.amountPence, merchant: t.merchant });
  }

  const found = [];
  for (const [key, list] of groups) {
    list.sort((a, b) => a.date.localeCompare(b.date));
    // Split one merchant into price groups, so two Apple subscriptions stay separate.
    const clusters = [];
    for (const payment of list) {
      let best = null;
      for (const cluster of clusters) {
        const last = cluster[cluster.length - 1];
        const difference = Math.abs(payment.amount - last.amount);
        if (amountsMatch(payment.amount, last.amount) && (!best || difference < best.difference)) {
          best = { cluster, difference };
        }
      }
      if (!best) clusters.push([payment]);
      else if (best.cluster[best.cluster.length - 1].date !== payment.date) best.cluster.push(payment);
    }
    for (const cluster of clusters) {
      const subscription = describe(key, cluster, today);
      if (subscription) found.push(subscription);
    }
  }
  return found.sort((a, b) => b.yearlyPence - a.yearlyPence);
}

// A subscription you typed in yourself.
function manualEntry(decision, today) {
  const nextExpected = nextDate(decision.frequency, decision.lastPaidDate);
  return {
    id: `manual|${decision.id}`,
    merchantKey: decision.merchantKey,
    merchant: decision.merchant,
    frequency: decision.frequency,
    possible: false,
    ...money(decision.frequency, decision.amountPence),
    amounts: [decision.amountPence],
    lastDate: decision.lastPaidDate,
    count: 1,
    nextExpected,
    priceRise: null,
    state: stateFor(decision.frequency, nextExpected, today),
  };
}

// Adds your Keep / Cancel / Not-one answers to the found subscriptions.
export function attachDecisions(found, decisions, today) {
  const used = new Set();
  const list = found.map((sub) => {
    let best = null;
    for (const d of decisions) {
      if (d.merchantKey !== sub.merchantKey) continue;
      const exact = sub.amounts.includes(d.amountPence);
      if (!exact && !amountsMatch(d.amountPence, sub.amountPence)) continue;
      const score = exact ? 0 : Math.abs(d.amountPence - sub.amountPence) + 1;
      if (!best || score < best.score) best = { d, score };
    }
    if (best) used.add(best.d.id);
    return { ...sub, decision: best?.d ?? null, status: best?.d.status ?? 'new' };
  });
  for (const d of decisions) {
    if (d.manual && d.status !== 'dismissed' && !used.has(d.id)) {
      list.push({ ...manualEntry(d, today), decision: d, status: d.status });
    }
  }
  return list;
}

// Payments that arrived after you marked something as cancelled.
export function chargedAfterCancel(transactions, decisions) {
  const hits = [];
  for (const d of decisions) {
    if (d.status !== 'cancel' || !d.cancelledOn) continue;
    const later = transactions
      .filter((t) => !t.excluded && t.amountPence < 0 && t.date > d.cancelledOn
        && merchantKey(t.merchant) === d.merchantKey && amountsMatch(-t.amountPence, d.amountPence))
      .sort((a, b) => b.date.localeCompare(a.date));
    if (later.length) hits.push({ decision: d, tx: later[0] });
  }
  return hits;
}

export function subscriptionTotals(subs) {
  const sum = (list) => list.reduce(
    (total, s) => ({ monthly: total.monthly + s.monthlyPence, yearly: total.yearly + s.yearlyPence }),
    { monthly: 0, yearly: 0 },
  );
  return {
    confirmed: sum(subs.filter((s) => s.status === 'keep' && s.state === 'active')),
    unreviewed: sum(subs.filter((s) => s.status === 'new' && s.state === 'active' && !s.possible)),
  };
}
