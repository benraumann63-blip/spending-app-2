// Puts each transaction in a category using keyword rules.
// Order of checks: your own rules, then the built-in rules, then Monzo's category,
// then "Income" (money in) or "Other" (money out).
// More specific rules win, so "uber eats" is checked before "uber".

import { normalise } from './merchants.js';

export const CATEGORIES = ['Groceries', 'Delivery', 'Takeaway', 'Subscriptions', 'Bills',
  'Transport', 'Shopping', 'Other', 'Income', 'Transfer'];

// Words match at the start of a word, so "mcdonald" also finds "McDonalds".
// Words ending in "!" must match a whole word, so "gym!" does not match "gymshark".
const BUILT_IN = {
  Groceries: 'aldi, tesco, sainsbury, lidl, asda, morrisons, waitrose, co op!, iceland!, ocado, spar!, farmfoods, m s simply food, costco',
  Delivery: 'deliveroo, uber eats, just eat, justeat, gopuff, getir',
  Takeaway: 'greggs, mcdonald, kfc, pizza, domino, burger king, subway!, nando, kebab, chippy, fish chip, costa!, starbucks, pret!, wagamama, five guys, taco bell, papa john, popeyes, takeaway',
  Subscriptions: 'netflix, spotify, disney plus, disneyplus, amazon prime, prime video, apple com bill, itunes, google one, google storage, youtube, now tv, nowtv, patreon, adobe, microsoft 365, dropbox, icloud, audible, xbox, playstation, puregym, pure gym, gym!, the gym group, anytime fitness, chatgpt, openai, anthropic, tidal!, paramount, crunchyroll, duolingo, headspace, strava, nordvpn, nord vpn, kindle unlimited',
  Bills: 'council, edf!, octopus energy, british gas, bt!, vodafone, ee!, o2!, giffgaff, virgin media, sky!, tv licen, thames water, severn trent, anglian water, united utilities, yorkshire water, ovo!, e on!, scottish power, talktalk, plusnet, voxi, lebara, tesco mobile, student loan, insurance',
  Transport: 'tfl, trainline, uber, bolt!, national rail, national express, stagecoach, first bus, arriva, shell!, bp!, esso!, petrol, lner, avanti, northern rail, metrolink, oyster!, railcard, parking, ringgo',
  Shopping: 'amazon, amzn, ebay, argos, primark, superdrug, boots!, tk maxx, next!, asos, currys, ikea, zara!, sports direct, jd sports, wilko, poundland, home bargains, etsy, temu!, shein, vinted, apple store',
};

export const DEFAULT_RULES = Object.entries(BUILT_IN).flatMap(([category, words]) =>
  words.split(', ').map((word) => ({
    matchText: word.replace('!', ''),
    category,
    whole: word.endsWith('!'),
  })));

// What Monzo's own category means for us (used only if no rule matches).
const MONZO_HINTS = {
  groceries: 'Groceries',
  'eating out': 'Takeaway',
  transport: 'Transport',
  shopping: 'Shopping',
  bills: 'Bills',
  income: 'Income',
};

// Longest text first, so the most specific rule wins.
function prepare(rules) {
  return rules
    .map((rule) => ({ text: normalise(rule.matchText), category: rule.category, whole: Boolean(rule.whole) }))
    .filter((rule) => rule.text)
    .sort((a, b) => b.text.length - a.text.length);
}

const find = (rules, haystack) =>
  rules.find((rule) => haystack.includes(rule.whole ? ` ${rule.text} ` : ` ${rule.text}`));

// Builds a function that categorises one transaction: tx -> { category, by }.
export function makeCategoriser(userRules = []) {
  const mine = prepare(userRules);
  const builtIn = prepare(DEFAULT_RULES);
  return (tx) => {
    if (tx.transferKind) return { category: 'Transfer', by: 'transfer' };
    const haystack = ` ${normalise(`${tx.merchant} ${tx.rawDescription}`)} `;
    const match = find(mine, haystack) ?? find(builtIn, haystack);
    if (match) return { category: match.category, by: 'rule' };
    const hint = MONZO_HINTS[String(tx.bankCategory ?? '').toLowerCase()];
    if (hint) return { category: hint, by: 'hint' };
    return { category: tx.amountPence > 0 ? 'Income' : 'Other', by: 'default' };
  };
}
