import './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { sayNumbers, sayWords } from '../utils/say-numbers.js';

const same = (rows) => { const bad = []; for (const [shown, said] of rows) { const got = sayNumbers(shown); if (got !== said) bad.push(`${shown}\n   got:  ${got}\n   want: ${said}`); } assert.equal(bad.join('\n'), ''); };

test('money: the unit after the amount, dollar or dollars', () => same([
  ['They lost $6.9 billion last year.', 'They lost six point nine billion dollars last year.'],
  ['a $5 million scam', 'a five million dollar scam'], ['the $5 million they lost', 'the five million dollars they lost'], ['A $20 bill and $100 bills.', 'A twenty dollar bill and one hundred dollar bills.'],
  ['a nearly $5 million crypto theft', 'a nearly five million dollar crypto theft'], ['Lost $5 million.', 'Lost five million dollars.'], ['the $5 million lost', 'the five million dollars lost'], ['$500 gift cards', 'five hundred dollar gift cards'],
  ['It took $5M, then $1.2B.', 'It took five million dollars, then one point two billion dollars.'], ['a $5M scam', 'a five million dollar scam'], ['$10k', 'ten thousand dollars'], ['$5-million scam', 'five million dollar scam'],
  ['$5-$10', 'five to ten dollars'], ['a $5-$10 fee', 'a five to ten dollar fee'], ['$5–$10', 'five to ten dollars'], ['$5-10 million', 'five to ten million dollars'], ['$5 million-$10 million', 'five million to ten million dollars'], ['$5M-$10M', 'five million to ten million dollars'], ['from $5 to $10', 'from five dollars to ten dollars'],
  ['$1', 'one dollar'], ['$1 million', 'one million dollars'], ['$19.99 a month', 'nineteen dollars and ninety nine cents a month'], ['$1.01', 'one dollar and one cent'], ['XRP hit $0.96.', 'X R P hit ninety six cents.'], ['$0.9642', 'zero point nine six four two dollars'], ['$17,366,758 in', 'seventeen million three hundred sixty six thousand seven hundred fifty eight dollars in'],
  ['$500+', 'five hundred plus dollars'], ['$5/month', 'five dollars a month'], ['$20/hr', 'twenty dollars an hour'], ['~$5', 'about five dollars'], ['(€5 million)', '(five million euros)'], ['£2.50', 'two pounds and fifty pence'], ['50¢', 'fifty cents'], ['US$5 billion', 'five billion dollars'], ['a $5-a-month plan', 'a five dollar a month plan'], ['"$5 million," he said', '"five million dollars," he said'],
]));

test('dates, times and years', () => same([
  ['Dec 28, 2026', 'December twenty eighth, twenty twenty six'], ['Nov. 17, 2026: gone', 'November seventeenth, twenty twenty six: gone'], ['on December 3 it', 'on December third it'], ['In Dec. 2025', 'In December twenty twenty five'], ['Dec 28-30', 'December twenty eighth to thirtieth'], ['May 5% fall', 'May five percent fall'],
  ['17 November 2026', 'seventeenth of November twenty twenty six'], ['12/28/2026', 'December twenty eighth, twenty twenty six'], ['2026-12-28', 'December twenty eighth, twenty twenty six'], ['9/11', 'nine eleven'],
  ['2025, 2009, 1905, 2000', 'twenty twenty five, two thousand nine, nineteen oh five, two thousand'], ['the 1990s, the 80s, the \'90s', 'the nineteen nineties, the eighties, the nineties'], ['2024-2025', 'twenty twenty four to twenty twenty five'], ['2025\'s', 'twenty twenty five\'s'],
  ['5:05 pm', 'five oh five P M'], ['9:00 AM sharp', 'nine A M sharp'], ['5pm', 'five P M'], ['at 9:00', 'at nine o\'clock'], ['3:45 p.m.', 'three forty five P M'], ['at 5 p.m. on', 'at five P M on'], ['9-5pm', 'nine to five P M'], ['17:30', 'seventeen thirty'], ['5.05pm', 'five oh five P M'], ['I am 5', 'I am five'],
]));

test('percent, ranges, fractions, phone numbers and units', () => same([
  ['80%', 'eighty percent'], ['5.5%', 'five point five percent'], ['5-10%', 'five to ten percent'], ['-5%', 'minus five percent'], ['60 %', 'sixty percent'], ['3-5 days', 'three to five days'], ['a 30-day hold', 'a thirty day hold'], ['a 24-hour wait', 'a twenty four hour wait'], ['1/2 of', 'one half of'], ['24/7', 'twenty four seven'], ['50-50', 'fifty fifty'], ['a 7-3 vote', 'a seven to three vote'], ['400+ victims', 'four hundred plus victims'],
  ['Call 911 now', 'Call nine one one now'], ['971 reports, 911 reports', 'nine hundred seventy one reports, nine hundred eleven reports'], ['1-800-555-0199', 'one, eight hundred, five five five, oh one nine nine'], ['(800) 555-0199.', '(eight hundred) five five five, oh one nine nine.'], ['10k followers', 'ten thousand followers'], ['5M people', 'five million people'], ['4K video', 'four K video'],
  ['5 lbs', 'five pounds'], ['16GB', 'sixteen gigabytes'], ['1 GB', 'one gigabyte'], ['60 mph', 'sixty miles an hour'], ['98.6°F', 'ninety eight point six degrees Fahrenheit'], ['#1 rule', 'number one rule'], ['No. 5', 'number five'], ['3 ways — not 4', 'three ways, not four'], ['the 21st, 2nd and 3rd', 'the twenty first, second and third'], ['1,343', 'one thousand three hundred forty three'], ['zip 02139', 'zip zero two one three nine'],
]));

test('laws, short names, sites and shouting', () => same([
  ['18 USC 1343', 'eighteen U S C thirteen forty three'], ['18 U.S.C. § 1343(a)', 'eighteen U S C section thirteen forty three A'], ['12 CFR 330.5', 'twelve C F R three thirty point five'], ['12 CFR Part 1005', 'twelve C F R Part ten oh five'], ['501(c)(3)', 'five oh one C three'], ['401(k)', 'four oh one K'], ['a 1099 form', 'a ten ninety nine form'],
  ['The FBI, FDIC, CFPB and FTC.', 'The F B I, F D I C, C F P B and F T C.'], ['XRP, BTC, USDC', 'X R P, B T C, U S D C'], ['the U.S. says', 'the U S says'], ['in the U.S.', 'in the U S.'], ['ATMs', 'A T M\'s'], ['AI and A.I. now', 'AI and AI now'], ['PSA251205', 'P S A two five one two zero five'], ['NASA, SIM, PINs', 'nasa, sim, pins'], ['SIM-swap', 'sim-swap'], ['2FA and 5G', 'two F A and five G'], ['COVID-19', 'covid nineteen'], ['Web3', 'Web three'], ['SHA-256', 'S H A two fifty six'],
  ['NEVER send MONEY. STOP. DO NOT PAY.', 'never send money. stop. do not pay.'], ['go to https://www.ftc.gov/scams?x=1', 'go to F T C dot gov slash scams'], ['ic3.gov.', 'I C three dot gov.'], ['consumer.ftc.gov', 'consumer dot F T C dot gov'], ['Smith vs. Jones', 'Smith versus Jones'], ['AT&T', 'A T and T'], ['ACT NOW, EVERY MONTH', 'act now, every month'], ['USPS, NCUA, XRPL, RLUSD', 'U S P S, N C U A, X R P L, R L U S D'], ['FINRA and OFAC', 'finra and ofac'], ['and/or', 'and or'], ['St. Louis on Main St.', 'Saint Louis on Main Street'],
]));

test('each word on screen keeps its own piece, and saying it twice changes nothing', () => {
  assert.deepEqual(sayWords(['over', '$6.9', 'billion,', 'gone']), ['over', 'six point nine', 'billion dollars,', 'gone']); assert.deepEqual(sayWords(['now', '—', '&', '—']).length, 4);
  for (const line of ['a $5 million scam on Dec 28, 2026 at 5:05 pm', '18 USC 1343, 80% of 400+ ATMs', '$5-$10 in the U.S. at ic3.gov', 'plain words, nothing else.']) { const once = sayNumbers(line); assert.equal(sayNumbers(once), once); assert.doesNotMatch(once, /[\d$%§]/); }
  // Odd text can't break it or take long.
  for (const odd of ['', '   ', '$', '$$$', '%%', '((((', '1/0', '99:99', '9'.repeat(400), '$1-$2-$3-$4', '-'.repeat(200), '😀 5', '1.2.3.4', '5-', '-5', '$.50', 'A'.repeat(5000), '1,2,3']) { const t0 = Date.now(); assert.equal(typeof sayNumbers(odd), 'string'); assert.ok(Date.now() - t0 < 200, `${odd.slice(0, 20)} took ${Date.now() - t0}`); }
});
