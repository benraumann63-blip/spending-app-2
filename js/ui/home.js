// Home: alerts, the latest full month, savings, and where the money went.

import { h, card, note, button } from './dom.js';
import { data, derived } from '../store.js';
import { formatPounds } from '../core/money.js';
import { monthLabel } from '../core/dates.js';
import { TRACKED } from '../core/reports.js';

const ROWS = [...TRACKED.map((c) => [c, c]), ['total', 'All spending']];

const shortMonth = (month) => `${monthLabel(month).slice(0, 3)} ${month.slice(2, 4)}`;

function comparison({ latest, previous, baseline }) {
  const columns = [
    latest && [shortMonth(latest.month), latest],
    previous && [shortMonth(previous.month), previous],
    baseline && ['Baseline', baseline],
  ].filter(Boolean);
  return h('table', {},
    h('thead', {}, h('tr', {}, h('th', {}, ''), columns.map(([label]) => h('th', {}, label)))),
    h('tbody', {}, ROWS.map(([key, label]) =>
      h('tr', {}, h('th', {}, label), columns.map(([, f]) => h('td', {}, formatPounds(f[key])))))));
}

function savings(report) {
  const { baseline, saving, latest } = report;
  const target = data.settings.savingsTargetPence;
  if (saving === null) {
    return card('Savings', note(baseline
      ? 'Your saving appears once a full month has passed since you started. Import both banks after the month ends.'
      : 'A baseline needs at least one full month, for both banks, from before your start date (set in Settings).'));
  }
  const text = saving >= 0
    ? `${formatPounds(saving)} less than your baseline`
    : `${formatPounds(-saving)} more than your baseline`;
  return card('Savings',
    h('p', { class: 'big' }, text),
    note(`${monthLabel(latest.month)}: takeaway, delivery and subscriptions, against an average of ${baseline.months.length} month(s).`),
    target > 0 && [
      h('progress', { max: target, value: Math.max(0, Math.min(saving, target)) }),
      note(saving >= target ? `Target of ${formatPounds(target)} reached.` : `Target ${formatPounds(target)} a month.`),
    ],
    saving > 0 && h('p', {}, `Suggestion: move ${formatPounds(saving)} into a Monzo Pot so it stays saved.`));
}

function breakdown(report) {
  const month = report.latest?.month ?? report.latestWithData;
  const entry = report.months.get(month);
  if (!entry) return null;
  const rows = Object.entries(entry.byCategory).sort((a, b) => b[1] - a[1]);
  return card(`Where it went: ${monthLabel(month)}`,
    h('dl', {}, rows.map(([name, pence]) => [h('dt', {}, name), h('dd', {}, formatPounds(pence))])));
}

export function renderHome(go) {
  if (data.transactions.length === 0) {
    return [card('Start here',
      h('p', {}, 'Export a CSV from Monzo and from NatWest, then import them. Everything stays on this phone.'),
      note('Import as much history as you can: a year or more finds more subscriptions.'),
      button('Import a bank file', () => go('settings')))];
  }
  const { alerts, report } = derived();
  return [
    alerts.length > 0 && h('ul', { class: 'alerts' }, alerts.map((alert) =>
      h('li', {}, h('button', { type: 'button', class: `alert ${alert.level}`, onclick: () => go(alert.go) }, alert.text)))),
    report.latest
      ? card('Latest full month', comparison(report))
      : card('Latest full month', note('No month is complete for every account yet. Import files that cover a whole month from each bank. You can change the dates a file covers when you import it.')),
    report.partial && card(`${monthLabel(report.partial.month)} (not complete)`,
      h('dl', {}, ROWS.map(([key, label]) => [h('dt', {}, label), h('dd', {}, formatPounds(report.partial[key]))]))),
    savings(report),
    breakdown(report),
  ];
}
