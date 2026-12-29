// Transactions: possible transfers, search, and changing one payment.

import { h, card, note, button, field, select, openDialog, act } from './dom.js';
import { data, derived, setCategory, setExcluded, confirmTransfer, rejectTransfer, unpair } from '../store.js';
import { formatPounds } from '../core/money.js';
import { formatDate, monthOf, monthLabel } from '../core/dates.js';
import { CATEGORIES } from '../core/categorise.js';
import { addDialog } from './subscriptions.js';

// Remembered while the app is open.
const filter = { search: '', category: '', month: '', limit: 60 };

function detail(tx) {
  return openDialog(tx.merchant, (close) => {
    const category = select(CATEGORIES.filter((c) => c !== 'Transfer').map((c) => [c, c]), tx.category);
    const all = h('input', { type: 'checkbox', checked: true });
    const run = (action, done) => async () => {
      close();
      await act(action, done);
    };
    return [
      h('p', { class: 'big' }, formatPounds(tx.amountPence)),
      note(`${formatDate(tx.date)} · ${tx.account}${tx.bankType ? ` · ${tx.bankType}` : ''}`),
      h('p', { class: 'wrap' }, tx.rawDescription),
      tx.transferPairId || tx.transferKind
        ? [
          h('p', {}, tx.transferKind ? 'This is money moved to savings, so it is not counted.' : 'This is a transfer between your accounts, so it is not counted.'),
          tx.transferPairId && button('Not a transfer', run(() => unpair(tx.id), 'Now counted again.'), 'secondary'),
        ]
        : [
          field('Category', category),
          h('label', { class: 'check' }, all, h('span', {}, 'Use for all payments from this merchant')),
          button('Save category', run(() => setCategory(tx.id, category.value, all.checked), 'Saved.')),
        ],
      button(tx.excluded ? 'Count this payment again' : 'Ignore this payment',
        run(() => setExcluded(tx.id, !tx.excluded)), 'secondary'),
      tx.amountPence < 0 && button('Add as a subscription', () => {
        close();
        addDialog({ merchant: tx.merchant, amount: (-tx.amountPence / 100).toFixed(2), date: tx.date });
      }, 'secondary'),
      button('Close', () => close(), 'secondary'),
    ];
  });
}

function row(tx) {
  return h('li', {}, h('button', { type: 'button', class: 'transaction', onclick: () => detail(tx) },
    h('span', {}, h('strong', {}, tx.merchant),
      h('small', {}, `${formatDate(tx.date)} · ${tx.category}${tx.excluded ? ' · ignored' : ''}`)),
    h('span', {}, formatPounds(tx.amountPence, { signed: true }))));
}

function transferQuestion({ out, into }) {
  return card('Is this a transfer between your accounts?',
    h('p', {}, `${formatPounds(-out.amountPence)} left ${out.account} on ${formatDate(out.date)} (${out.merchant}).`),
    h('p', {}, `The same amount reached ${into.account} on ${formatDate(into.date)} (${into.merchant}).`),
    h('div', { class: 'buttons' },
      button('Yes, my own money', () => act(() => confirmTransfer(out, into)), 'small'),
      button('No', () => act(() => rejectTransfer(out, into)), 'small secondary')));
}

export function renderTransactions() {
  if (data.transactions.length === 0) return [card('', note('Nothing imported yet.'))];

  const results = h('div');
  const months = [...new Set(data.transactions.map((t) => monthOf(t.date)))].sort().reverse();

  const draw = () => {
    const words = filter.search.trim().toLowerCase();
    const found = data.transactions
      .filter((t) => (!filter.category || t.category === filter.category)
        && (!filter.month || monthOf(t.date) === filter.month)
        && (!words || `${t.merchant} ${t.rawDescription}`.toLowerCase().includes(words)))
      .sort((a, b) => b.date.localeCompare(a.date));
    const total = found.filter((t) => !t.excluded).reduce((sum, t) => sum + t.amountPence, 0);
    results.replaceChildren(
      note(`${found.length} payment(s), ${formatPounds(total, { signed: true })} in total`),
      h('ul', { class: 'plain list' }, found.slice(0, filter.limit).map(row)),
      ...(found.length > filter.limit
        ? [button('Show more', () => { filter.limit += 100; draw(); }, 'secondary')] : []));
  };

  const update = (key) => (event) => {
    filter[key] = event.target.value;
    filter.limit = 60;
    draw();
  };
  draw();

  return [
    derived().ask.slice(0, 5).map(transferQuestion),
    h('div', { class: 'card' },
      field('Search', h('input', { type: 'search', value: filter.search, oninput: update('search') })),
      field('Category', select([['', 'All categories'], ...CATEGORIES.map((c) => [c, c])], filter.category, { onchange: update('category') })),
      field('Month', select([['', 'All months'], ...months.map((m) => [m, monthLabel(m)])], filter.month, { onchange: update('month') }))),
    results,
  ];
}
