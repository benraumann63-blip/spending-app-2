// The short warnings on the Home screen. Simple fixed rules, so they are easy to trust.

import { formatPounds } from './money.js';
import { daysBetween, monthLabel, formatDate } from './dates.js';

export function buildAlerts({ transactions, report, subscriptions, charged, askCount, settings, today }) {
  if (transactions.length === 0) return [];
  const alerts = [];
  const add = (text, go, level = 'warn') => alerts.push({ text, go, level });

  for (const { decision, tx } of charged) {
    add(`${decision.merchant} charged ${formatPounds(-tx.amountPence)} on ${formatDate(tx.date)}, after you marked it cancelled.`, 'subscriptions');
  }

  if (askCount) {
    add(`${askCount} payment pair(s) may be transfers between your own accounts. Please check them.`, 'transactions');
  }

  const fresh = subscriptions.filter((s) => s.status === 'new' && !s.possible && s.state === 'active').length;
  if (fresh) add(`${fresh} repeating payment(s) found. Review them.`, 'subscriptions', 'info');

  for (const s of subscriptions) {
    if (s.priceRise && s.status !== 'dismissed' && daysBetween(s.priceRise.date, today) <= 90) {
      add(`${s.merchant} went up from ${formatPounds(s.priceRise.from)} to ${formatPounds(s.priceRise.to)}.`, 'subscriptions');
    }
  }

  if (report.latestWithData) {
    const delivery = report.months.get(report.latestWithData).byCategory.Delivery ?? 0;
    if (delivery > settings.deliveryLimitPence) {
      const soFar = report.partial ? ' so far' : '';
      add(`Delivery in ${monthLabel(report.latestWithData)} is ${formatPounds(delivery)}${soFar}, over your ${formatPounds(settings.deliveryLimitPence)} limit.`, 'transactions');
    }
  }

  const { latest, previous } = report;
  if (latest && previous && latest.Takeaway > previous.Takeaway) {
    add(`Takeaway rose from ${formatPounds(previous.Takeaway)} in ${monthLabel(previous.month)} to ${formatPounds(latest.Takeaway)} in ${monthLabel(latest.month)}.`, 'transactions');
  }

  const other = transactions.filter((t) => t.category === 'Other' && !t.excluded && !t.transferPairId).length;
  if (other) add(`${other} payment(s) are in "Other". Sorting them makes the totals more accurate.`, 'transactions', 'info');

  if (!settings.lastBackupAt) {
    add('No backup yet. Save one, in case the phone clears the app.', 'settings');
  } else if (daysBetween(settings.lastBackupAt, today) > 30) {
    add(`Your last backup was on ${formatDate(settings.lastBackupAt)}. Save a new one.`, 'settings');
  }
  return alerts;
}
