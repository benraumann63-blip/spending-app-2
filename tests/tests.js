// Tests for the logic files. All data here is made up.

import { parsePence, formatPounds } from '../js/core/money.js';
import { parseBankDate } from '../js/core/dates.js';
import { parseCsv } from '../js/parsers/csv.js';
import { parseBankFile } from '../js/parsers/index.js';
import { cleanNatWestMerchant } from '../js/core/merchants.js';
import { makeCategoriser } from '../js/core/categorise.js';
import { planImport, suggestCoverage } from '../js/core/importer.js';
import { findTransfers } from '../js/core/transfers.js';
import { detectSubscriptions, attachDecisions, chargedAfterCancel } from '../js/core/subscriptions.js';
import { buildReport, completeMonths } from '../js/core/reports.js';
import { buildBackup, readBackup, emptyData, DEFAULT_SETTINGS } from '../js/core/backup.js';

const results = [];
function test(name, run) {
  try {
    run();
    results.push([true, name]);
  } catch (error) {
    results.push([false, `${name}: ${error.message}`]);
  }
}
function equal(actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`expected ${e}, got ${a}`);
}
function throws(run, includes = '') {
  try {
    run();
  } catch (error) {
    if (!error.message.includes(includes)) throw new Error(`wrong error: ${error.message}`);
    return;
  }
  throw new Error('expected an error');
}

const MONZO = 'Transaction ID,Date,Time,Type,Name,Emoji,Category,Amount,Currency,Local amount,Local currency,Notes and #tags,Address,Receipt,Description,Category split,Money Out,Money In\n';
const monzoRow = (id, date, name, amount, type = 'Card payment', category = 'General') =>
  `${id},${date},12:00:00,${type},${name},🚌,${category},${amount},GBP,${amount},GBP,,,,${name} GBR,,${amount < 0 ? amount : ''},${amount > 0 ? amount : ''}\n`;
const NATWEST = 'Date,Type,Description,Value,Balance,Account Name,Account Number\n';
const natRow = (date, description, value, type = 'POS', account = '123456-12345678') =>
  `${date},${type},"${description}",${value},100.00,BIBBLE C,${account}\n`;

let next = 0;
const tx = (date, amountPence, merchant, extra = {}) => ({
  id: `t${++next}`, date, amountPence, merchant, rawDescription: merchant, account: 'Monzo', source: 'monzo',
  category: 'Other', categorySetBy: 'default', ...extra,
});
const pays = (merchant, amount, dates, extra) => dates.map((d) => tx(d, -amount, merchant, extra));

test('money is read as whole pence', () => {
  equal(['£1,234.56', '-7.40', '(5.00)', '-£0.05', '7.4', '12'].map(parsePence), [123456, -740, -500, -5, 740, 1200]);
  throws(() => parsePence('seven'), 'not an amount');
  equal([formatPounds(123456), formatPounds(-5), formatPounds(740, { signed: true })], ['£1,234.56', '-£0.05', '+£7.40']);
});

test('both date styles are read, day first', () => {
  equal(['01/02/2026', '13 Dec 2026', '2026-12-03'].map(parseBankDate), ['2026-02-01', '2026-12-13', '2026-12-03']);
  throws(() => parseBankDate('31/02/2026'), 'not a real date');
});

test('CSV quotes, commas and line breaks', () => {
  equal(parseCsv('\uFEFF\r\na,b\r\n"x, ""y""\nz",2\r\n'), [['a', 'b'], ['x, "y"\nz', '2']]);
  throws(() => parseCsv('a,"b'), 'never closed');
});

test('Monzo file, emoji, empty columns and Pots', () => {
  const file = parseBankFile(MONZO + monzoRow('tx_1', '03/12/2026', 'WILLIE BUS', -7.4, 'Card payment', 'Transport')
    + monzoRow('tx_2', '04/12/2026', 'Holiday', -20, 'Pot transfer'));
  equal([file.bank, file.transactions.length, file.coversFrom, file.coversTo, file.warnings.length],
    ['Monzo', 2, '2026-12-03', '2026-12-04', 0]);
  equal(file.transactions.map((t) => t.transferKind), [null, 'pot']);
});

test('NatWest file: two accounts, round-ups, no full account numbers', () => {
  const file = parseBankFile(NATWEST
    + natRow('13 Dec 2026', 'willie boys, Chilli squid , VIA MOBILE - LVP , FP 23/05/23 10 , 15316005687198000N', -7, 'DPD')
    + natRow('12 Nov 2025', 'ROUND UP TO 7412', -0.05, 'TFR', '121758-94850123'));
  equal(file.accounts, ['NatWest …5678', 'NatWest …0123']);
  equal(file.transactions[0].merchant, 'willie boys');
  equal(file.transactions[1].transferKind, 'saving');
  if (JSON.stringify(file.transactions).includes('12345678')) throw new Error('full account number kept');
  equal(cleanNatWestMerchant('ALDI STORES 1234 ,LEEDS ,GB'), 'ALDI STORES');
});

test('NatWest card payments, faster payments and money in are named by the payee', () => {
  const file = parseBankFile(NATWEST
    + natRow('10 Dec 2026', '0487 09DEC26 D , CITY CINEMA , LONDON GB', -12.99)
    + natRow('11 Dec 2026', 'SAM SMITH, taxi , VIA MOBILE - LVP , FP 14/11/26 10 , 11111001111168000N', -5, 'DPC')
    + natRow('11 Dec 2026', 'ALEX JONES, CALENDAR , FP 02/11/26 2841 , 11111111111111111', 12.55, 'BAC'));
  equal(file.transactions.map((t) => t.merchant), ['CITY CINEMA', 'SAM SMITH', 'ALEX JONES']);
  equal(['4821 03DEC26 C , NETFLIX.COM , LONDON GB', '4821 03DEC26 DELIVEROO ,LONDON', '0487 09DEC26 D TESCO STORES 3321']
    .map(cleanNatWestMerchant), ['NETFLIX.COM', 'DELIVEROO', 'TESCO STORES']);
  const monthly = ['03 Sep', '03 Oct', '03 Nov', '03 Dec']
    .map((day) => natRow(`${day} 2026`, `4821 ${day.replace(' ', '').toUpperCase()}26 C , SOME CLUB , LEEDS GB`, -8)).join('');
  const rows = planImport(parseBankFile(NATWEST + monthly), [], [], 'a').fresh;
  equal(detectSubscriptions(rows, '2026-12-20').map((s) => [s.merchant, s.frequency]), [['SOME CLUB', 'monthly']]);
});

test('wrong files are refused and a bad row stops the whole import', () => {
  throws(() => parseBankFile(''), 'empty');
  throws(() => parseBankFile('%PDF-1.7'), 'not a CSV');
  throws(() => parseBankFile(NATWEST), 'no transactions');
  throws(() => parseBankFile('hello,world\n1,2'), 'do not recognise');
  throws(() => parseBankFile(NATWEST + natRow('13 Dec 2026', 'ok', -1) + natRow('13 Dxc 2026', 'bad', -1)), 'Row 2');
});

test('importing twice or overlapping adds nothing extra', () => {
  const coffee = natRow('01 Dec 2026', 'CAFE', -2.5);
  const first = planImport(parseBankFile(NATWEST + coffee + coffee), [], [], 'a');
  equal(first.fresh.length, 2);
  const again = planImport(parseBankFile(NATWEST + coffee + coffee), first.fresh, [], 'b');
  equal([again.fresh.length, again.duplicates], [0, 2]);
  const more = planImport(parseBankFile(NATWEST + coffee + coffee + coffee), first.fresh, [], 'c');
  equal([more.fresh.length, more.duplicates], [1, 2]);
});

test('a changed NatWest description is pointed out', () => {
  const first = planImport(parseBankFile(NATWEST + natRow('01 Dec 2026', 'PENDING SHOP', -9)), [], [], 'a');
  const second = planImport(parseBankFile(NATWEST + natRow('01 Dec 2026', 'SHOP LTD', -9)), first.fresh, [], 'b');
  equal(second.possibleDuplicates.length, 1);
});

test('suggested file dates', () => {
  equal(suggestCoverage({ coversFrom: '2026-11-01', coversTo: '2026-11-28' }, '2026-12-29').to, '2026-11-30');
  equal(suggestCoverage({ coversFrom: '2026-12-01', coversTo: '2026-12-20' }, '2026-12-29').to, '2026-12-29');
});

test('categories: specific rules win and your rules come first', () => {
  const of = makeCategoriser();
  const category = (merchant, amountPence = -100) => of({ merchant, rawDescription: '', amountPence }).category;
  equal(['UBER EATS', 'UBER TRIP', 'McDonalds', 'PureGym', 'GYMSHARK', 'TESCO MOBILE', 'TESCO STORES'].map((m) => category(m)),
    ['Delivery', 'Transport', 'Takeaway', 'Subscriptions', 'Other', 'Bills', 'Groceries']);
  equal([category('A FRIEND', 500), category('TESCO', 500)], ['Income', 'Groceries']);
  const mine = makeCategoriser([{ matchText: 'tesco', category: 'Shopping' }]);
  equal(mine({ merchant: 'TESCO STORES', rawDescription: '', amountPence: -1 }).category, 'Shopping');
});

test('transfers: certain ones removed, a friend is only asked about', () => {
  const rows = [
    tx('2026-11-30', -5000, 'TO MONZO', { account: 'NatWest …5678', source: 'natwest' }),
    tx('2026-12-01', 5000, 'B BIBBLE'),
    tx('2026-12-05', -1000, 'SAM', { account: 'NatWest …5678', source: 'natwest' }),
    tx('2026-12-05', 1000, 'ALEX'),
    tx('2026-12-10', -700, 'SHOP'),
    tx('2026-12-20', 700, 'SHOP REFUND', { account: 'NatWest …5678', source: 'natwest' }),
  ];
  const found = findTransfers(rows, []);
  equal([found.auto.length, found.ask.length], [1, 1]);
  equal(findTransfers(rows, ['Alex Q']).auto.length, 2);
});

test('subscriptions: price rise, missed month, February and 4-week cycle', () => {
  const rows = [
    ...pays('NETFLIX', 999, ['2026-01-15', '2026-02-15', '2026-03-15']), ...pays('NETFLIX', 1099, ['2026-04-15']),
    ...pays('MISSED', 500, ['2026-01-10', '2026-02-10', '2026-04-10']),
    ...pays('GYM', 2000, ['2026-01-05', '2026-02-02', '2026-03-02', '2026-03-30']),
    ...pays('ALDI', 4000, ['2026-03-07', '2026-03-14', '2026-03-21', '2026-03-28'], { category: 'Groceries' }),
    ...pays('DOMAIN', 1200, ['2025-03-01', '2026-03-01']),
    ...pays('TWICE', 300, ['2026-03-01', '2026-04-01']),
    ...pays('APPLE', 99, ['2026-02-01', '2026-03-01', '2026-04-01']),
    ...pays('APPLE', 899, ['2026-02-12', '2026-03-12', '2026-04-12']),
  ];
  const subs = detectSubscriptions(rows, '2026-04-20');
  const by = (name) => subs.filter((s) => s.merchant === name);
  equal(by('NETFLIX').map((s) => [s.frequency, s.priceRise.from, s.priceRise.to, s.yearlyPence]), [['monthly', 999, 1099, 13188]]);
  equal(by('MISSED')[0].frequency, 'monthly');
  equal([by('GYM')[0].frequency, by('GYM')[0].yearlyPence], ['fourweekly', 26000]);
  equal(by('ALDI').length, 0);
  equal(by('DOMAIN')[0].frequency, 'yearly');
  equal(by('TWICE')[0].possible, true);
  equal(by('APPLE').length, 2);
  equal(detectSubscriptions(rows, '2026-09-01').find((s) => s.merchant === 'NETFLIX').state, 'lapsed');
});

test('keep survives a price rise, and a charge after cancelling is caught', () => {
  const rows = [...pays('NETFLIX', 999, ['2026-01-15', '2026-02-15', '2026-03-15']), ...pays('NETFLIX', 1099, ['2026-04-15'])];
  const keep = { id: 'd', merchantKey: 'netflix', amountPence: 999, status: 'keep' };
  equal(attachDecisions(detectSubscriptions(rows, '2026-04-20'), [keep], '2026-04-20')[0].status, 'keep');
  const cancel = { ...keep, status: 'cancel', cancelledOn: '2026-03-20' };
  equal(chargedAfterCancel(rows, [cancel]).map((h) => h.tx.date), ['2026-04-15']);
});

const cover = (account, from, to) => ({ id: account + from, coverage: [{ account, from, to }] });

test('a month is complete only when every account covers all of it', () => {
  const imports = [cover('Monzo', '2026-09-01', '2026-10-15'), cover('Monzo', '2026-10-16', '2026-11-30'),
    cover('NatWest', '2026-09-03', '2026-11-30')];
  equal(completeMonths(imports, [], '2026-12-29'), ['2026-10', '2026-11']);
  equal(completeMonths(imports, ['NatWest'], '2026-12-29'), ['2026-09', '2026-10', '2026-11']);
});

test('baseline, saving, refunds and ignored rows', () => {
  const rows = [
    tx('2026-09-05', -3000, 'A', { category: 'Takeaway' }), tx('2026-10-05', -5000, 'A', { category: 'Takeaway' }),
    tx('2026-11-05', -4000, 'A', { category: 'Takeaway' }), tx('2026-12-05', -2000, 'A', { category: 'Takeaway' }),
    tx('2026-12-06', 500, 'A', { category: 'Takeaway' }), tx('2026-12-07', -9999, 'B', { category: 'Takeaway', excluded: true }),
    tx('2026-12-08', -9999, 'C', { category: 'Transfer' }),
  ];
  const settings = { ...DEFAULT_SETTINGS, trackingStartDate: '2026-12-01' };
  const before = buildReport(rows, [cover('Monzo', '2026-09-01', '2026-12-20')], settings, '2026-12-29');
  equal([before.baseline.Takeaway, before.saving, before.partial], [4000, null, { month: '2026-12', total: 1500, Takeaway: 1500, Delivery: 0, Subscriptions: 0 }]);
  const after = buildReport(rows, [cover('Monzo', '2026-09-01', '2026-12-31')], settings, '2027-01-03');
  equal([after.latest.month, after.latest.Takeaway, after.saving], ['2026-12', 1500, 2500]);
});

test('backup round trip, and damaged files are refused', () => {
  const data = emptyData();
  data.transactions = planImport(parseBankFile(MONZO + monzoRow('tx_9', '01/12/2026', 'ALDI', -10)), [], [], 'a').fresh;
  equal(readBackup(JSON.parse(JSON.stringify(buildBackup(data)))), data);
  throws(() => readBackup({ app: 'other' }), 'not a Spending backup');
  throws(() => readBackup({ ...buildBackup(data), transactions: [{ id: 'x' }] }), 'damaged');
});

const failed = results.filter(([ok]) => !ok).length;
document.getElementById('results').append(...results.map(([ok, name]) => {
  const item = document.createElement('li');
  item.textContent = `${ok ? 'PASS' : 'FAIL'} ${name}`;
  return item;
}));
document.getElementById('summary').textContent = `${results.length - failed} of ${results.length} passed`;
document.title = `DONE ${failed}`;
