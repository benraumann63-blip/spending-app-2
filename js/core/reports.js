// Monthly totals, the baseline and the saving. Spending is shown as a positive number.

import { monthOf, monthStart, monthEnd, addMonths, addDays, monthsInRange } from './dates.js';

export const TRACKED = ['Takeaway', 'Delivery', 'Subscriptions'];
const NOT_SPENDING = new Set(['Income', 'Transfer']);

export const emptyTotals = () => ({ total: 0, byCategory: {} });

// month -> { total, byCategory }. Refunds reduce the total of their category.
export function monthlyTotals(transactions) {
  const months = new Map();
  for (const t of transactions) {
    if (t.excluded || t.transferPairId || t.transferKind || NOT_SPENDING.has(t.category)) continue;
    const month = monthOf(t.date);
    if (!months.has(month)) months.set(month, emptyTotals());
    const entry = months.get(month);
    entry.total -= t.amountPence;
    entry.byCategory[t.category] = (entry.byCategory[t.category] ?? 0) - t.amountPence;
  }
  return months;
}

// account -> date ranges covered by imported files, joined where they touch or overlap.
export function coverageByAccount(imports, ignoredAccounts = []) {
  const map = new Map();
  for (const item of imports) {
    for (const c of item.coverage) {
      if (ignoredAccounts.includes(c.account)) continue;
      if (!map.has(c.account)) map.set(c.account, []);
      map.get(c.account).push({ from: c.from, to: c.to });
    }
  }
  for (const [account, ranges] of map) {
    ranges.sort((a, b) => a.from.localeCompare(b.from));
    const joined = [ranges[0]];
    for (const range of ranges.slice(1)) {
      const last = joined[joined.length - 1];
      if (range.from <= addDays(last.to, 1)) {
        if (range.to > last.to) last.to = range.to;
      } else {
        joined.push(range);
      }
    }
    map.set(account, joined);
  }
  return map;
}

// Past months that every account covers from the first day to the last.
export function completeMonths(imports, ignoredAccounts, today) {
  const coverage = coverageByAccount(imports, ignoredAccounts);
  if (coverage.size === 0) return [];
  const accounts = [...coverage.values()];
  const first = accounts.flat().map((r) => r.from).sort()[0];
  return monthsInRange(monthOf(first), addMonths(monthOf(today), -1)).filter((month) =>
    accounts.every((ranges) => ranges.some((r) => r.from <= monthStart(month) && r.to >= monthEnd(month))));
}

// One month as { total, Takeaway, Delivery, Subscriptions }.
function figures(months, month) {
  const entry = months.get(month) ?? emptyTotals();
  const out = { total: entry.total };
  for (const category of TRACKED) out[category] = entry.byCategory[category] ?? 0;
  return out;
}

export function buildReport(transactions, imports, settings, today) {
  const months = monthlyTotals(transactions);
  const complete = completeMonths(imports, settings.ignoredAccounts, today);
  const latest = complete.at(-1) ?? null;
  const previous = latest && complete.includes(addMonths(latest, -1)) ? addMonths(latest, -1) : null;
  const latestWithData = [...months.keys()].sort().at(-1) ?? null;
  const startMonth = settings.trackingStartDate ? monthOf(settings.trackingStartDate) : null;

  // Baseline: the average of the last 3 complete months before you started.
  let baseline = null;
  const before = startMonth ? complete.filter((m) => m < startMonth).slice(-3) : [];
  if (before.length) {
    const all = before.map((m) => figures(months, m));
    baseline = { months: before };
    for (const key of ['total', ...TRACKED]) {
      baseline[key] = Math.round(all.reduce((sum, f) => sum + f[key], 0) / all.length);
    }
  }

  let saving = null;
  if (baseline && latest && latest >= startMonth) {
    const now = figures(months, latest);
    saving = TRACKED.reduce((sum, category) => sum + baseline[category] - now[category], 0);
  }

  return {
    months,
    complete,
    baseline,
    saving,
    latestWithData,
    partial: latestWithData && !complete.includes(latestWithData)
      ? { month: latestWithData, ...figures(months, latestWithData) } : null,
    latest: latest ? { month: latest, ...figures(months, latest) } : null,
    previous: previous ? { month: previous, ...figures(months, previous) } : null,
  };
}
