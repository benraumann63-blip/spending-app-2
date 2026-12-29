// The shape of the saved data, and checks for backup files.

import { isISODate } from './dates.js';

export const DATA_VERSION = 2;

export const DEFAULT_SETTINGS = {
  savingsTargetPence: 0,
  deliveryLimitPence: 3000,
  trackingStartDate: null,
  ownNames: [],
  ignoredAccounts: [],
  lastBackupAt: null,
};

export const emptyData = () => ({
  transactions: [], imports: [], rules: [], subscriptions: [], settings: { ...DEFAULT_SETTINGS },
});

export function buildBackup(data, now = new Date().toISOString()) {
  const { transactions, imports, rules, subscriptions, settings } = data;
  return {
    app: 'spending', version: DATA_VERSION, exportedAt: now,
    transactions, imports, rules, subscriptions, settings,
  };
}

const text = (v) => typeof v === 'string';

const CHECKS = {
  transactions: (t) => text(t.id) && isISODate(t.date) && Number.isInteger(t.amountPence)
    && text(t.account) && text(t.merchant) && text(t.rawDescription) && text(t.category),
  imports: (i) => text(i.id) && Array.isArray(i.coverage)
    && i.coverage.every((c) => text(c.account) && isISODate(c.from) && isISODate(c.to)),
  rules: (r) => text(r.id) && text(r.matchText) && text(r.category),
  subscriptions: (s) => text(s.id) && text(s.merchantKey) && Number.isInteger(s.amountPence) && text(s.status),
};

// Checks a backup completely before anything is replaced. Returns clean data or throws.
export function readBackup(input) {
  if (input?.app !== 'spending') throw new Error('That is not a Spending backup file.');
  if (input.version > DATA_VERSION) throw new Error('That backup is from a newer version of the app. Update the app first.');
  for (const [name, check] of Object.entries(CHECKS)) {
    if (!Array.isArray(input[name]) || !input[name].every((item) => item && check(item))) {
      throw new Error(`The backup file is damaged (${name}). Nothing was changed.`);
    }
  }
  const settings = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    const value = input.settings?.[key];
    const fallback = DEFAULT_SETTINGS[key];
    if (Array.isArray(fallback)) {
      if (Array.isArray(value)) settings[key] = value.filter(text);
    } else if (typeof fallback === 'number') {
      if (Number.isInteger(value) && value >= 0) settings[key] = value;
    } else if (value === null || isISODate(value)) {
      settings[key] = value ?? null;
    }
  }
  const { transactions, imports, rules, subscriptions } = input;
  return { transactions, imports, rules, subscriptions, settings };
}
