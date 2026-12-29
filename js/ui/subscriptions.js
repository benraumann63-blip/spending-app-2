// Subscriptions: review found payments, keep or cancel them, add your own.

import { h, card, note, button, field, select, openDialog, act, toast } from './dom.js';
import { derived, decide, addSubscription, forgetDecision } from '../store.js';
import { formatPounds, parsePence } from '../core/money.js';
import { formatDate, todayISO } from '../core/dates.js';
import { FREQUENCIES, subscriptionTotals } from '../core/subscriptions.js';

const frequencyOptions = Object.entries(FREQUENCIES).map(([key, f]) => [key, f.label]);

// Also used from the Transactions screen, already filled in.
export function addDialog(start = {}) {
  return openDialog('Add a subscription', (close) => {
    const name = h('input', { type: 'text', value: start.merchant ?? '', maxlength: 60 });
    const amount = h('input', { type: 'text', inputmode: 'decimal', value: start.amount ?? '' });
    const frequency = select(frequencyOptions, 'monthly');
    const date = h('input', { type: 'date', value: start.date ?? todayISO() });
    const save = async () => {
      let amountPence;
      try {
        amountPence = Math.abs(parsePence(amount.value));
      } catch {
        amountPence = 0;
      }
      if (!name.value.trim() || !amountPence || !date.value) {
        toast('Fill in a name, an amount and the last paid date.', true);
        close();
        return;
      }
      close();
      await act(() => addSubscription({
        merchant: name.value.trim(), amountPence, frequency: frequency.value, lastPaidDate: date.value,
      }), 'Subscription added.');
    };
    return [
      field('Name, as your bank shows it', name),
      field('Amount (£)', amount),
      field('How often', frequency),
      field('Last paid', date),
      button('Add', save),
      button('Cancel', () => close(), 'secondary'),
    ];
  });
}

function item(sub) {
  const answer = (status, label, kind) =>
    button(label, () => act(() => decide(sub, status)), `small ${kind}`);
  return h('li', { class: 'card' },
    h('div', { class: 'row' }, h('strong', {}, sub.merchant), h('span', {}, formatPounds(sub.amountPence))),
    h('p', {}, `${FREQUENCIES[sub.frequency].label} · ${formatPounds(sub.yearlyPence)} a year`),
    note(`Last paid ${formatDate(sub.lastDate)} · next about ${formatDate(sub.nextExpected)}`),
    sub.possible && note('Only seen twice, so this is a guess.'),
    sub.priceRise && h('p', { class: 'error' },
      `Price went up from ${formatPounds(sub.priceRise.from)} to ${formatPounds(sub.priceRise.to)}.`),
    sub.status === 'cancel' && note(`You marked this cancelled on ${formatDate(sub.decision.cancelledOn)}.`),
    h('div', { class: 'buttons' },
      sub.status === 'new' && [
        answer('keep', 'Keep', ''),
        answer('cancel', 'I cancelled it', 'secondary'),
        answer('dismissed', 'Not one', 'secondary'),
      ],
      sub.status === 'keep' && answer('cancel', 'I cancelled it', 'secondary'),
      sub.status !== 'new' && button(sub.decision.manual ? 'Remove' : 'Undo my answer',
        () => act(() => forgetDecision(sub.decision.id)), 'small secondary')));
}

export function renderSubscriptions() {
  const { subscriptions } = derived();
  const shown = subscriptions.filter((s) => s.status !== 'dismissed');
  const totals = subscriptionTotals(shown);
  const groups = [
    ['To review', shown.filter((s) => s.status === 'new' && s.state === 'active')],
    ['Keeping', shown.filter((s) => s.status === 'keep' && s.state === 'active')],
    ['Cancelled', shown.filter((s) => s.status === 'cancel')],
    ['Looks stopped', shown.filter((s) => s.status !== 'cancel' && s.state === 'lapsed')],
  ];
  const dismissed = subscriptions.filter((s) => s.status === 'dismissed');

  return [
    card('Cost',
      h('dl', {},
        h('dt', {}, 'Keeping'), h('dd', {}, `${formatPounds(totals.confirmed.monthly)} a month`),
        h('dt', {}, ''), h('dd', {}, `${formatPounds(totals.confirmed.yearly)} a year`),
        h('dt', {}, 'Still to review'), h('dd', {}, `${formatPounds(totals.unreviewed.monthly)} a month`)),
      note('Marking something cancelled does not cancel it. Cancel with the company first. Payments through Apple or PayPal may hide the real service: check iPhone Settings, your name, Subscriptions.')),
    groups.map(([title, list]) => list.length > 0 && [h('h2', {}, title), h('ul', { class: 'plain' }, list.map(item))]),
    shown.length === 0 && card('', note('No repeating payments found yet. They need about three payments, so import more history.')),
    dismissed.length > 0 && h('details', { class: 'card' },
      h('summary', {}, `Marked "not one" (${dismissed.length})`),
      dismissed.map((s) => button(`Bring back ${s.merchant}`,
        () => act(() => forgetDecision(s.decision.id)), 'small secondary'))),
    button('Add one yourself', () => addDialog(), 'secondary'),
  ];
}
