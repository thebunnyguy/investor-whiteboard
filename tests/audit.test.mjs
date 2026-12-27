// What the December 2026 audit found, one test for each fault, so none can come back unnoticed.
// The sums were right; what the board said around them, and some of its verdicts, were not always.
// Every figure here is for Brightleaf Tea or another made-up company. None of it is real.
// Run with: npm test
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { runChecks } from '../skills/whiteboard/scripts/lib/change.mjs';
import { cashMap, debtMap, forcesMap, priceMap, promisesMap, valueMap } from '../skills/whiteboard/scripts/lib/draw.mjs';
import { planForces, placeId } from '../skills/whiteboard/scripts/lib/forces.mjs';
import { putSources } from '../skills/whiteboard/scripts/lib/model.mjs';
import { planPromises, promiseRows } from '../skills/whiteboard/scripts/lib/promises.mjs';
import { apart, checkNumbers, exact, pastGrowth, pc, priceNeeds, series, signed, testLine, valueCases, withUnit } from '../skills/whiteboard/scripts/lib/sums.mjs';
import { ADVICE, ASSUMED, NUMBERS, brightleaf, point, putNumbers, sample, sandbox, toolCheck, wordsOf, yearly } from './brightleaf.mjs';

const CASES = { careful: { growth: 5, margin: 13 }, middle: { growth: 9 }, hopeful: { growth: 13, margin: 17 } };
const TODAY = new Date('2026-12-22T12:00:00');
const has = (list, expected) => assert.ok(list.some((x) => expected.test(x)), `expected ${expected}, got: ${list.join(' / ') || 'nothing'}`);
const lacks = (text, unwanted) => assert.ok(!unwanted.test(text), `should not say ${unwanted}: ${text.match(unwanted)?.[0]}`);

/** Brightleaf with assumptions (and cases, when given) set the way the server stores them. `change` edits the figures first. */
function priced({ assume = ASSUMED, cases = null, change = null, numbers = NUMBERS } = {}) {
  const board = brightleaf(numbers);
  if (change) change(board.figures);
  board.assume = Object.fromEntries(Object.entries(assume).map(([k, value]) => [k, k === 'method' ? value : { value, by: 'assistant', why: 'Set for this test.' }]));
  if (cases) board.cases = Object.fromEntries(Object.entries(cases).map(([k, set]) => [k, { set, by: 'assistant', why: 'What would have to happen, for this test.', said: '' }]));
  return board;
}
const setPrice = (value) => (figs) => { series(figs, 'price').points[0].value = value; };
const box = (map, id) => map.nodes.find((n) => n.id === id);
const step = (map, title) => map.walkthrough.find((s) => s.title === title)?.text || '';
/** A map that is drawn and passes the same checks as any other, or the test stops here. */
function drawn(built, board) {
  assert.deepEqual(built.errors, []);
  assert.deepEqual(toolCheck(board, built.map).errors, []);
  lacks(wordsOf(built.map), /undefined|NaN|\[object|\d\.\d{5,}/);
  return built.map;
}
/** A lender: profit, shareholders' funds, and what all its shares cost. */
const lender = (profit, book, cost, before = profit * 0.9) => [
  yearly('profit', { '2024-03': before, '2025-03': profit }),
  point('book', '2025-03-31', book),
  point('market-value', '2025-07-01', cost)
];
function lent(figures, assume) {
  const board = brightleaf();
  board.figures = [];
  putNumbers(board, { figures });
  board.assume = Object.fromEntries(Object.entries(assume).map(([k, value]) => [k, k === 'method' ? value : { value, by: 'assistant', why: 'Set for this test.' }]));
  return board;
}

// ---- The price map when growing faster makes a company worth less ---------------------------

test('when new sales cost more to build than they bring back, the map says no rate of growth earns the price, and why', () => {
  const heavy = { ...ASSUMED, margin: 25, invest: 250, after: 3 };
  const needs = priceNeeds(brightleaf().figures, heavy).needs.growth;
  assert.deepEqual([needs.none, needs.best.growth], ['never', 0], 'the sum is highest with level sales, and still short');
  const board = priced({ assume: heavy });
  const map = drawn(priceMap(board), board);
  assert.equal(box(map, 'grow').value, 'no growth rate earns it');
  assert.match(box(map, 'grow').detail, /Each 100 put into growing brings back about 7\.5 a year after tax \(100 of new yearly sales costs 250 to build and brings back 18\.8\)\. An owner needs 12 on each 100, so growing faster makes the business worth less\..*The sum is highest when sales stay level/);
  assert.match(map.summary, /no rate of growth earns today's price/);
  lacks(wordsOf(map), /more than 60%|Faster, and more|without any growth/);
  assert.ok(!map.nodes.some((n) => n.id.startsWith('if-')), 'with no single rate to compare with, no nudges are shown');
  // The same business, cheap: level sales come to less than the price, so it is not "earned without any growth".
  const cheap = priced({ assume: { ...ASSUMED, margin: 14, invest: 300, after: 2 }, change: setPrice(250) });
  assert.match(drawn(priceMap(cheap), cheap).summary, /no rate of growth earns today's price/);
  // Cases that differ only in growth come out upside down. The refusal says why, and does not blame a "kinder" case.
  has(valueCases(brightleaf().figures, heavy, { careful: { growth: 3 }, middle: { growth: 6 }, hopeful: { growth: 9 } }).errors, /although it grows slower\. Under these assumptions growing faster makes it worth less: each 100 put into growing brings back about 7\.5 a year after tax \(100 of new yearly sales costs 250/);
});

test('"more than 60% a year" is said only when the sum was still rising at the fastest rate tried', () => {
  const wild = priced({ change: setPrice(480000) });
  const map = drawn(priceMap(wild), wild);
  assert.equal(box(map, 'grow').value, 'more than 60% a year');
  assert.match(map.summary, /even 60% growth a year for \d+ years would not earn today's price/);
});

test('a price that needs no growth says how far the business could shrink, and is never shown as a minus growth rate', () => {
  const board = priced({ assume: { ...ASSUMED, years: 5 }, change: setPrice(200) });
  const map = drawn(priceMap(board), board);
  assert.match(box(map, 'grow').value, /^none: could shrink \d+(\.\d)?%$/);
  assert.match(map.summary, /today's price needs no growth for 5 years: sales could shrink \d+(\.\d)?% a year, as long as they then grow 5% a year\./);
  lacks(wordsOf(map), /grow -\d|-\d+(\.\d)?% a year/);
  // Earned at every rate tried: said as that, not as "none" from the slowest rate alone.
  const free = priced({ change: setPrice(1) });
  assert.equal(box(drawn(priceMap(free), free), 'grow').value, 'none at all');
});

test('a lender that earns no more than its owners need is not told that growing faster earns more', () => {
  const thin = { method: 'lender', return: 13, years: 8, after: 5, earns: 10 };
  const board = lent(lender(1000, 10000, 7300), thin);
  const map = drawn(priceMap(board), board);
  // Followed through its own balance sheet, such a lender is worth less the faster it grows, at every rate. So the price is earned only up to a rate.
  assert.equal(box(map, 'grow').value, 'no faster than 0.9%');
  assert.match(box(map, 'grow').detail, /only if profit grows no faster than 0\.9% a year for 8 years\. It earns 10 on each 100 of its funds, too little beside the 13% an owner needs for growing to add anything\./);
  lacks(wordsOf(map), /Faster, and more|more than 60%|past a point/);
  // Priced above its own funds, nothing the sums try earns it. The sum is highest at the slowest rate tried, so the claim is kept to what was tried.
  const dear = lent(lender(1000, 10000, 12000), thin);
  const dearMap = drawn(priceMap(dear), dear);
  assert.equal(box(dearMap, 'grow').value, 'no growth rate earns it', 'the sum never reaches it, at any rate tried');
  assert.match(box(dearMap, 'grow').detail, /no rate the sums try earns today's price, from shrinking a fifth a year to growing 60%\..*The sum is higher the faster profit shrinks/);
  // And the same numbers are refused by neither map and accepted by the other: a lender cannot outgrow what it earns for ever.
  has(priceNeeds(lender(1000, 10000, 7300), { ...thin, earns: 4 }).errors, /"after" \(5\) must be below "earns" \(4\)/);
});

test('"how long it must last" is not answered when lasting longer would make it worth less', () => {
  const board = priced({ assume: { ...ASSUMED, growth: 2 }, change: setPrice(200) });
  const map = drawn(priceMap(board), board);
  assert.ok(!box(map, 'long'), 'growth of 2% is slower than the 5% that follows, so there is no "faster growth" to last');
  lacks(wordsOf(map), /keep growing for 1 year/);
});

// ---- Signs, digits and dates --------------------------------------------------------------------

test('a loss is said as a loss, in the box and in the walk-through alike', () => {
  const board = priced({ change: (figs) => { series(figs, 'op-profit').points[0].value = -120; } });
  const map = drawn(priceMap(board), board);
  assert.equal(box(map, 'keeps').value, 'a loss of 5 per 100');
  assert.match(step(map, 'Against what it has done'), /It loses 5 on every 100 of sales today/);
  lacks(wordsOf(map), /It keeps 5 of every 100/);
  assert.deepEqual([signed(-14), signed(31), signed(-0.001)], ['-14', '31', '0']);
});

test('money that went out goes in as a plain amount, and figures that cannot exist are refused', () => {
  const refuses = (figures, expected) => has(checkNumbers({ figures }, brightleaf()).errors, expected);
  refuses([yearly('capex', { '2025-03': -90 })], /"capex" is money that went out.*leave the sign off/);
  refuses([yearly('dividends', { '2025-03': -120 })], /"dividends" is money that went out/);
  refuses([point('price', '2025-07-02', 0, 'Rs', ['px'])], /"price" must be above zero/);
  refuses([point('shares', '2025-06-30', -1, 'crore')], /"shares" must be above zero/);
  refuses([point('cash', '2025-02-31', 300)], /a day that exists/);
  assert.deepEqual(checkNumbers({ figures: [yearly('cash-ops', { '2025-03': -60 }), yearly('profit', { '2025-03': -50 })] }, brightleaf()).errors, [], 'a loss, or a year that used up cash, is a real figure');
  has(priceNeeds(brightleaf().figures, { ...ASSUMED, years: 7.5 }).errors, /"years" is 7\.5; it must be a whole number/);
  has(valueCases(brightleaf().figures, ASSUMED, { ...CASES, middle: { growth: 9, years: 7.5 } }).errors, /middle: "years" is 7\.5/);
});

test('a percentage keeps its decimal, so a reading never prints the same as the line it has crossed', () => {
  assert.deepEqual([pc(34.6), pc(10.04), pc(21.52), pc(150.4), pc(-3.8)], ['34.6%', '10%', '21.5%', '150%', '-3.8%']);
  const margin = { id: 'margin-q', name: 'Profit margin', unit: '%', every: 'quarter', points: [{ period: '2025-06', value: 34.6, source: ['ar25'] }] };
  assert.match(testLine({ when: 'below', level: 35 }, margin, new Date('2025-08-01T12:00:00')).text, /^Profit margin was 34\.6% in Apr-Jun 2025: below 35% has happened\.$/);
  // Money too: a reading a hair under the line is written out in full, never rounded up onto it.
  assert.deepEqual(apart(2699.6, 2700, 'Rs crore'), ['Rs 2,699.6 crore', 'Rs 2,700 crore']);
  assert.deepEqual(apart(10.04, 10, '%'), ['10.04%', '10%']);
  assert.deepEqual(apart(2650, 2700, 'Rs crore'), ['Rs 2,650 crore', 'Rs 2,700 crore'], 'figures that already differ stay short');
  assert.equal(testLine({ when: 'below', level: 8 }, { ...margin, unit: 'of every 100', points: [{ period: '2025-06', value: 8.8, source: ['ar25'] }] }, new Date('2025-08-01T12:00:00')).state, 'close', 'exactly a tenth away is within a tenth');
  // What the price needs and what it has managed are told apart when they are close.
  const near = priced({ change: setPrice(410) });
  const map = drawn(priceMap(near), near);
  assert.match(box(map, 'grow').value, /^\d+\.\d% a year for 10 years$/);
  assert.notEqual(box(map, 'grow').value.split(' ')[0], box(map, 'did').value.split(' ')[0]);
});

test('figures that were put in are shown as they were put in, and a nudge is a clean number', () => {
  assert.deepEqual([exact(14.07), exact(104.4), exact(1543.63), exact(484.1, 'Rs'), withUnit(480, 'US$')], ['14.07', '104.4', '1,543.63', '484.1', 'US$480']);
  const board = priced({ assume: { ...ASSUMED, margin: 16.4, growth: 10.8 }, cases: CASES, change: (figs) => { series(figs, 'price').points[0].value = 57.47; series(figs, 'shares').points[0].value = 104.4; } });
  const price = drawn(priceMap(board), board);
  assert.equal(box(price, 'price').value, 'Rs 57.47');
  assert.match(box(price, 'whole').detail, /\(104\.4 crore\)/);
  assert.equal(box(price, 'keep').sub, 'if sales grew 10.8% a year', 'an assumption is shown as it was set, not rounded');
  for (const map of [price, drawn(valueMap(board), board)]) {
    lacks(wordsOf(map), /14\.39|\d\.\d{4,}/);
    assert.ok(map.nodes.some((n) => n.label === 'If it kept only 14.4 of every 100'), '16.4 less 2 is 14.4');
  }
});

// ---- The growth record, and what the price is dated ------------------------------------------------

test('the growth record names the year it runs to, and never calls a three-year average "last year"', () => {
  const gap = priced({ numbers: { ...NUMBERS, figures: NUMBERS.figures.map((f) => (f.id === 'sales' ? yearly('sales', { '2022-03': 1500, '2025-03': 2400 }) : f)) } });
  const map = drawn(priceMap(gap), gap);
  assert.deepEqual([box(map, 'did').value, box(map, 'did').sub], ['17% a year', 'over the 3 years to Mar 2025']);
  lacks(wordsOf(map), /last year/);
  // Readings more than five years apart: said as that, not as "only one year of sales".
  const odd = priced({ numbers: { ...NUMBERS, figures: NUMBERS.figures.map((f) => (f.id === 'sales' ? yearly('sales', { '2018-03': 1500, '2025-03': 2400 }) : f)) } });
  assert.match(box(drawn(priceMap(odd), odd), 'did').detail, /No two readings of sales in the numbers table are a whole number of years apart, up to five/);
});

test('a latest-twelve-months reading moves the start of the sums without wiping out the full years\' record', () => {
  const board = priced({ cases: CASES });
  putNumbers(board, { figures: [yearly('sales', { '2025-09': 2500 })] });
  const record = pastGrowth(series(board.figures, 'sales'));
  assert.deepEqual(record.map((h) => [h.years, h.to]), [[1, '2025-03'], [3, '2025-03']], 'the record still runs to the last full year');
  const map = drawn(priceMap(board), board);
  assert.match(box(map, 'did').detail, /Sales grew 10\.1% in the year to Mar 2025.*The newest reading, for the twelve months to Sep 2025, has no reading a year before it/);
  assert.match(box(map, 'assume').detail, /The sums start from the twelve months to Sep 2025\./);
  assert.deepEqual(valueCases(board.figures, ASSUMED, { ...CASES, middle: { growth: 12 } }).warnings.filter((w) => /middle case/.test(w)).length, 1, 'a case kinder than the record is still questioned');
});

test('accounts much older than the price are flagged, not passed off as "last year"', () => {
  const board = priced({ cases: CASES });
  putNumbers(board, { sources: [{ id: 'px26', title: 'Closing price (sample)', url: 'https://example.com/px26', type: 'exchange', date: '2026-12-01' }], figures: [point('price', '2026-12-01', 480, 'Rs', ['px26'])] });
  board.maps.push({ ...priceMap(board).map, tool: 'price' });
  has(runChecks(board, TODAY).issues.map((i) => i.text), /The sums on the price maps start from the year to Mar 2025, 21 months before the price they are set against\. Put the latest twelve months/);
  lacks(wordsOf(priceMap(board).map), /last year/);
});

test('the share price keeps its own date, and what all the shares cost is the price times the count that is shown', () => {
  const board = priced({ cases: CASES });
  putNumbers(board, { figures: [point('market-value', '2025-03-31', 6150)] });
  const price = drawn(priceMap(board), board);
  assert.deepEqual([box(price, 'price').sub, box(price, 'whole').value], ['1 Jul 2025', 'Rs 6,000 crore'], '480 times 12.5 crore, dated when the price was');
  assert.equal(box(drawn(valueMap(board), board), 'price').sub, '1 Jul 2025');
  // With no share count, the reported figure is used, and is not called "price times shares".
  const whole = priced({ numbers: { ...NUMBERS, figures: [...NUMBERS.figures.filter((f) => !['price', 'shares'].includes(f.id)), point('market-value', '2025-07-01', 6000)] } });
  lacks(wordsOf(drawn(priceMap(whole), whole)), /times the number of shares/);
});

test('an estimate is shown as an estimate, wherever a sum is built on it', () => {
  const guessed = priced({ cases: CASES, change: (figs) => { Object.assign(series(figs, 'price').points[0], { basis: 'estimate', source: [], note: 'Read off a chart, not from the exchange.' }); } });
  assert.equal(box(drawn(priceMap(guessed), guessed), 'price').basis, 'estimate');
  assert.equal(box(drawn(valueMap(guessed), guessed), 'price').basis, 'estimate');
  const cash = brightleaf();
  putNumbers(cash, { figures: [yearly('cash-ops', { '2025-03': 250 }), { ...yearly('capex', { '2025-03': 90 }), points: [{ period: '2025-03', value: 90, basis: 'estimate', note: 'Read off a chart in the presentation.' }] }] });
  assert.equal(box(drawn(cashMap(cash), cash), 'left').basis, 'estimate', 'cash left over rests on an estimate of what was spent');
});

// ---- What a share could be worth -----------------------------------------------------------------

test('a case in which sales shrink gets nothing back from what was put in earlier', () => {
  const shrink = valueCases(brightleaf().figures, ASSUMED, { ...CASES, careful: { growth: -5, margin: 13, after: 0 } });
  assert.deepEqual(shrink.errors, []);
  // The same sum the long way: no money comes back as sales fall.
  let sales = 2400;
  let all = 0;
  for (let y = 1; y <= 900; y++) { const next = sales * (y <= 10 ? 0.95 : 1); all += ((next * 0.13 * 0.75) - Math.max(0, next - sales) * 0.4) / 1.12 ** y; sales = next; }
  assert.equal(shrink.cases[0].shown, Number(((all - 150 + 300) / 12.5).toPrecision(3)));
  // Putting in more for each 100 of new sales cannot make a shrinking business worth more.
  const heavier = valueCases(brightleaf().figures, { ...ASSUMED, invest: 100 }, { ...CASES, careful: { growth: -5, margin: 13, after: 0 } });
  assert.equal(heavier.cases[0].shown, shrink.cases[0].shown);
  // A case that already ends level is not told to do what the tool would refuse.
  lacks(shrink.warnings.join(' '), /or less/);
  has(valueCases(brightleaf().figures, ASSUMED, { ...CASES, careful: { growth: -5, margin: 13 } }).warnings, /The careful case shrinks 5% a year at first and then grows 5% a year for ever.*set "after" to 0 in this case/);
});

test('the value map reads the right way round, and says what the far-away part is a share of', () => {
  const board = priced({ cases: CASES });
  const map = drawn(valueMap(board), board);
  assert.match(box(map, 'lean').sub, /^not Rs 378 a share, as in the middle case$/, 'never "the middle case comes to" under an "if"');
  assert.equal(box(map, 'far').sub, 'of what the business itself comes to, after year 10');
  assert.match(box(map, 'far').detail, /Of about Rs 378 a share: Rs 12 is the cash it holds today less its loans, Rs \d+ is earned in the first 10 years, and Rs \d+ after them\./);
  assert.match(box(map, 'far').detail, /it then grows 5% a year for ever, keeping and putting in the same as before/, 'what is assumed after the growth years is said');
  assert.match(box(map, 'shared').detail, /if an owner needed 13%, the middle case would come to about Rs 327 a share, and at 11%, to about Rs 446 a share/, 'what the range leaves out is said');
  assert.match(box(map, 'price').detail, /The sums start from the year to Mar 2025\./);
  assert.ok(!ADVICE.test(wordsOf(map)));
});

test('a price equal to a case is said to be the same as it, and a long summary keeps its last words', () => {
  const equal = priced({ cases: CASES, change: setPrice(238) });
  assert.match(drawn(valueMap(equal), equal).summary, /against Rs 238 today\. The price is the same as what the careful case comes to\./);
  const close = priced({ cases: CASES, change: setPrice(237.6) });
  assert.match(drawn(valueMap(close), close).summary, /against Rs 237\.6 today\. The price is below what even the careful case comes to/, 'shown as it was put in, so the comparison can be seen');
  const whole = priced({ cases: { careful: { growth: 5 }, middle: { growth: 9 }, hopeful: { growth: 13 } }, numbers: { ...NUMBERS, figures: [...NUMBERS.figures.filter((f) => !['price', 'shares'].includes(f.id)), point('market-value', '2025-07-01', 9800)] }, assume: { ...ASSUMED, margin: 30 } });
  const summary = drawn(valueMap(whole), whole).summary;
  assert.match(summary, /It is not a forecast or a target\.$/);
  assert.ok(summary.length <= 240);
});

test('a lender case that earns less on its funds starts from less profit, and a lender with nothing left is not said to have loans', () => {
  const assume = { method: 'lender', return: 12, years: 8, after: 5, earns: 16 };
  const figures = lender(1000, 6250, 9800); // it earns 16 on each 100 of its funds today
  const r = valueCases(figures, assume, { careful: { growth: 5, earns: 10 }, middle: { growth: 5 }, hopeful: { growth: 5, earns: 20 } });
  assert.deepEqual(r.errors, []);
  // Growing 5% for ever on funds that earn 10, 16 and 20. Each year it pays out its profit less the rise in its funds, and funds are profit over what it earns.
  const paid = (earns) => (1000 * (earns / 16) * (1.05 - 5 / earns)) / (0.12 - 0.05);
  assert.deepEqual(r.cases.map((c) => c.shown), [10, 16, 20].map((e) => Number(paid(e).toPrecision(3))));
  has(valueCases(figures.filter((f) => f.id !== 'book'), assume, { careful: { growth: 3 }, middle: { growth: 5 }, hopeful: { growth: 7 } }).errors, /needs "book"/);
});

// ---- Profit to cash, and debt ---------------------------------------------------------------------

test('a loss, and a year that spent more than it produced, are said in words and not as minus figures', () => {
  const board = brightleaf();
  putNumbers(board, { figures: [yearly('cash-ops', { '2025-03': 20 }), yearly('capex', { '2025-03': 60 })] });
  series(board.figures, 'profit').points[0].value = -50;
  const map = drawn(cashMap(board), board);
  assert.match(map.summary, /^In the year to Mar 2025 the accounts show a loss of Rs 50 crore, yet Rs 20 crore arrived as cash\. After Rs 60 crore spent on the business, it was Rs 40 crore short\./);
  assert.deepEqual([box(map, 'profit').label, box(map, 'profit').value, box(map, 'left').label, box(map, 'left').value], ['Loss after tax', 'Rs 50 crore', 'Short after that spending', 'Rs 40 crore']);
  lacks(wordsOf(map), /minus Rs|That left minus/);
  // Spending more than all the cash produced has no honest thickness as "a share of 100": the link says what it is.
  const link = map.edges.find((e) => e.from === 'ops' && e.to === 'capex');
  assert.deepEqual([link.weight, /more than all the cash the business produced/.test(link.detail)], [undefined, true]);
});

test('whether the sums match the cash on hand does not depend on the unit, and a link says what its share is of', () => {
  const sums = (unit, k) => { const board = brightleaf(); board.figures = []; const y = (id, v) => ({ ...yearly(id, { '2025-03': v * k }), unit }); putNumbers(board, { figures: [y('profit', 1.8), y('cash-ops', 2.1), y('capex', 0.6), y('dividends', 0.4), y('buybacks', 0.5), { id: 'cash', unit, every: 'point', points: [{ period: '2024-03-31', value: 3.2 * k, source: ['ar25'] }, { period: '2025-03-31', value: 2.9 * k, source: ['ar25'] }] }] }); return box(drawn(cashMap(board), board), 'kept').detail; };
  for (const detail of [sums('$ billion', 1), sums('$ million', 1000)]) { assert.match(detail, /It did not go into its savings: the cash on hand fell by \$(0\.3 billion|300 million) over the year\. The difference of \$(0\.9 billion|900 million) went on things this map does not show/); lacks(detail, /which (matches|agrees)|…/); }
  const board = brightleaf();
  putNumbers(board, { figures: [yearly('cash-ops', { '2025-03': 250 }), yearly('capex', { '2025-03': 90 }), yearly('dividends', { '2025-03': 120 })] });
  assert.match(drawn(cashMap(board), board).edges.find((e) => e.to === 'dividends').detail, /^Rs 120 crore: 48 of every 100 of the cash the business produced, and 75 of every 100 of the cash left over\.$/);
});

test('the Debt map takes nothing off that is not in the table, and counts a business that is using cash up', () => {
  const debt = { unit: 'Rs crore', asOf: '2025-03', source: ['ar25'], lines: 100, due: [{ by: '2025-09', amount: 200, what: 'Bank loans' }, { by: '2026-03', amount: 200 }, { by: '2027-03', amount: 300 }, { by: '2028-03', amount: 400 }] };
  const missing = brightleaf();
  putNumbers(missing, { figures: [yearly('cash-ops', { '2025-03': 250 })] });
  missing.debt = debt;
  const map = drawn(debtMap(missing), missing);
  assert.match(box(map, 'business').detail, /What it spent on equipment and building products that year is not in the numbers table, so nothing has been taken off for it: the true figure is lower/);
  assert.deepEqual(map.nodes.filter((n) => n.id.startsWith('due-')).map((n) => n.id), ['due-2025-09', 'due-2026-03', 'due-2027-03', 'due-2028-03'], 'a repayment is named by its month, not by its place in the list');
  lacks(wordsOf(map), /\b1 months\b|last year/);
  // A business using up Rs 150 crore a year: the Rs 300 crore on hand is gone before a loan due in two years.
  const burning = brightleaf();
  putNumbers(burning, { figures: [yearly('cash-ops', { '2025-03': -60 }), yearly('capex', { '2025-03': 90 })] });
  burning.debt = { unit: 'Rs crore', asOf: '2025-03', source: ['ar25'], due: [{ by: '2027-03', amount: 250, what: 'Term loan' }] };
  const tight = drawn(debtMap(burning), burning);
  assert.deepEqual([box(tight, 'business').label, box(tight, 'business').value], ['Cash the business uses up', 'Rs 150 crore a year']);
  assert.match(tight.summary, /which the business is using up at Rs 150 crore a year\. The first repayment that cash alone does not cover is due by Mar 2027: it needs new borrowing/);
  lacks(wordsOf(tight), /produced Rs 0 crore|covers every repayment/);
});

test('loans on the Debt map that disagree with the numbers table are flagged', () => {
  const board = brightleaf();
  putNumbers(board, { figures: [yearly('cash-ops', { '2025-03': 250 }), yearly('capex', { '2025-03': 90 })] });
  board.debt = { unit: 'Rs crore', asOf: '2025-03', source: ['ar25'], due: [{ by: '2026-03', amount: 500 }, { by: '2028-03', amount: 600 }] };
  board.maps.push({ ...debtMap(board).map, tool: 'debt' });
  has(runChecks(board, TODAY).issues.filter((i) => i.level === 'conflict').map((i) => i.text), /The Debt map lists Rs 1,100 crore owed, more than the Rs 150 crore in the numbers table/);
});

// ---- What management promised ---------------------------------------------------------------------

const promise = (extra = {}) => ({ label: 'New packing plant running', what: 'Have the new packing plant working and shipping.', who: 'the chief executive', said: '2024-05-20', by: '2025-12', source: ['call24'], ...extra });
/** Records promises on a board and returns it. A refusal fails the test, unless it is what is being tested. */
function promised(input, board = brightleaf(), today = TODAY) {
  const plan = planPromises(input, board, { today });
  assert.deepEqual(plan.errors, []);
  putSources(board, input.sources);
  board.promises = plan.promises;
  return board;
}
const refused = (input, board, expected, today = TODAY) => has(planPromises(input, board, { today }).errors, expected);
const quarterly = (points) => ({ id: 'income-q', name: 'Total income, each quarter', unit: 'Rs crore', every: 'quarter', points: Object.entries(points).map(([period, value]) => ({ period, value, source: ['ar25'] })) });
const income = (extra = {}) => promise({ label: 'Income past Rs 900 crore a quarter', what: 'Take total income past Rs 900 crore in a quarter.', said: '2026-10-28', by: '2027-03', test: { measure: 'income-q', atLeast: 900, ...extra } });

test('a promise that has just passed its date is called that, and never "not due yet"', () => {
  const board = promised({ add: [promise({ by: '2026-11' }), promise({ label: 'Hire a finance chief', by: '2026-10' }), promise({ label: 'Launch in Brazil', by: '2026-09' }), promise({ label: 'Move to the new campus', by: '2026-12' })] });
  assert.deepEqual(promiseRows(board, TODAY).map((r) => [r.by, r.name]), [['2026-09', 'Date passed, no word found'], ['2026-10', 'Just fallen due'], ['2026-11', 'Just fallen due'], ['2026-12', 'Not due yet']]);
  const map = drawn(promisesMap(board, TODAY), board);
  assert.match(map.summary, /^Of three promises that have come due or moved, one has passed its date with no word found and two have just fallen due, with no word yet\. One more is not due yet\./);
  assert.deepEqual([box(map, 'record').value, box(map, 'record').sub], ['nothing settled yet', '3 with no word yet'], 'what is not known is not counted as kept or as not kept');
});

test('a broken promise that does not fit on the map is still named, and nothing is said to have "not slipped"', () => {
  const kept = (label, by) => promise({ label, by, outcome: { happened: 'done', on: by, result: 'done as promised', source: ['ar25'] } });
  const board = promised({ add: [promise({ label: 'Open 40 tea rooms', by: '2024-09', outcome: { happened: 'missed', on: '2024-10', result: 'only half were open', source: ['ar25'] } }), kept('Pay back the bank loan', '2025-06'), kept('Tea bags without plastic', '2025-09'), kept('New website live', '2025-12'), kept('Second packing line', '2026-03'), promise({ label: 'Iced tea in every state', by: '2027-06' }), promise({ label: 'Train 2,000 growers', by: '2028-03' })] });
  const map = drawn(promisesMap(board, TODAY), board);
  assert.ok(!box(map, 'p1'), 'the oldest one is the one that drops off the six-box map');
  assert.match(step(map, 'The ones that slipped'), /"Open 40 tea rooms" was not kept: only half were open\. One of these is not drawn on the map/);
  lacks(wordsOf(map), /Nothing (recorded )?has slipped|may miss the next one/);
  assert.match(step(map, 'What it tells you'), /It is not a prediction of what they will do next/);
});

test('a promise about a number is read against every reported reading since it was made', () => {
  const board = (points) => putNumbers(brightleaf(), { figures: [quarterly(points)] });
  const stands = (b, when, p = income()) => promiseRows(promised({ add: [p] }, b, new Date('2026-12-22T12:00:00')), new Date(when))[0];
  // Reached a quarter early. If it had to stand at the date, the board says where it already is and waits.
  const early = stands(board({ '2026-09': 878, '2026-12': 910 }), '2027-01-20T12:00:00');
  assert.deepEqual([early.state, /It was already at Rs 910 crore in Oct-Dec 2026\. The reading for Jan-Mar 2027 settles it\./.test(early.text)], ['waiting', true]);
  // If reaching it by the date was the promise, it is kept, whatever the next quarter brings.
  const reached = stands(board({ '2026-09': 878, '2026-12': 910, '2027-03': 895 }), '2027-05-20T12:00:00', income({ when: 'by' }));
  assert.deepEqual([reached.state, reached.value], ['kept', 'Rs 910 crore']);
  assert.match(reached.text, /The promise was at least Rs 900 crore by Mar 2027\. Oct-Dec 2026 came to Rs 910 crore\. That was three months ahead of the date\./);
  assert.equal(stands(board({ '2026-09': 878, '2026-12': 910, '2027-03': 895 }), '2027-05-20T12:00:00').state, 'missed', 'at the date, it had slipped back');
  // A reading from before the promise was made settles nothing.
  assert.equal(stands(board({ '2026-06': 950, '2026-09': 878 }), '2027-01-20T12:00:00', income({ when: 'by' })).state, 'waiting');
  // Reached after the first date: kept late from the quarter it was reached, not from a later date it was moved to.
  const late = stands(board({ '2026-09': 878, '2027-03': 880, '2027-06': 905, '2027-09': 890 }), '2027-11-20T12:00:00');
  assert.deepEqual([late.state, /It got there in Apr-Jun 2027, at Rs 905 crore: three months after the date first given\./.test(late.text)], ['late', true]);
});

test('only a reported figure settles a promise, the newest in its month, written so it can be told from the level', () => {
  const sales = (atLeast, extra = {}) => promise({ label: 'Sales past the mark', what: 'Take yearly sales past the mark.', by: '2026-03', test: { measure: 'sales', atLeast }, ...extra });
  const row = (b, p) => promiseRows(promised({ add: [p] }, b), TODAY)[0];
  // An estimate settles nothing, and cannot freeze the map: it draws, and says the estimate is there.
  const guessed = putNumbers(brightleaf(), { figures: [{ ...yearly('sales', {}), points: [{ period: '2026-03', value: 2750, basis: 'estimate', note: 'Nine months of results, scaled up to twelve.' }] }] });
  const open = promised({ add: [sales(2700)] }, guessed);
  assert.deepEqual([promiseRows(open, TODAY)[0].state, /An estimate of Rs 2,750 crore for the year to Mar 2026 is in the numbers table\. The reported figure will settle this/.test(promiseRows(open, TODAY)[0].text)], ['silent', true]);
  drawn(promisesMap(open, TODAY), open);
  // A hair under the line is written out in full, never as the level itself.
  const near = row(putNumbers(brightleaf(), { figures: [yearly('sales', { '2026-03': 2699.6 })] }), sales(2700));
  assert.deepEqual([near.state, near.value, near.result], ['missed', 'Rs 2,699.6 crore', 'promised: at least Rs 2,700 crore']);
  // Two readings in the month it was due: the later one speaks for the month.
  const cash = putNumbers(brightleaf(), { figures: [{ id: 'cash', unit: 'Rs crore', every: 'point', points: [{ period: '2026-03-05', value: 400, source: ['ar25'] }, { period: '2026-03-31', value: 600, source: ['ar25'] }] }] });
  const held = row(cash, promise({ label: 'Hold Rs 500 crore of cash', what: 'Keep at least Rs 500 crore of cash on hand.', by: '2026-03', test: { measure: 'cash', atLeast: 500 } }));
  assert.deepEqual([held.state, /On 31 Mar 2026 it stood at Rs 600 crore\./.test(held.text)], ['kept', true]);
});

test('nothing that is recorded can overrule the numbers table, by any route', () => {
  const board = putNumbers(brightleaf(), { figures: [yearly('sales', { '2026-03': 2650 })] });
  const sales = promise({ label: 'Sales past 2700', what: 'Take yearly sales past Rs 2,700 crore.', by: '2026-03', test: { measure: 'sales', atLeast: 2700 } });
  promised({ add: [sales] }, board);
  const done = { results: [{ id: 'p1', happened: 'done', on: '2026-03', result: 'they said they got there', source: ['ar25'] }] };
  refused(done, board, /the numbers table already settles it as "not kept"/);
  // Pushing it back does not open a way round: the first date was missed, and the shortfall stays in view.
  promised({ moved: [{ id: 'p1', to: '2027-03', said: '2026-05-20', why: 'A weak monsoon held sales back', source: ['ar25'] }] }, board);
  const row = promiseRows(board, TODAY)[0];
  assert.deepEqual([row.state, row.value], ['moved', 'Rs 2,650 crore']);
  assert.match(row.text, /The year to Mar 2026 came to Rs 2,650 crore\. It was then pushed back to Mar 2027\. A weak monsoon held sales back\./);
  refused(done, board, /this promise is about a number, so the reported figure settles it, not a result in words\. Put the reading for Mar 2027 into the numbers table/);
  refused({ add: [{ ...sales, label: 'Sales past 2700 again', moved: [{ to: '2027-03', said: '2026-05-20', source: ['ar25'] }], outcome: done.results[0] }] }, board, /the reported figure settles it, not a result in words/);
  // A new date its series is never reported for could never be tested, so it is not taken.
  refused({ moved: [{ id: 'p1', to: '2027-09', said: '2026-11-20', source: ['ar25'] }] }, board, /2027-09 is not the end of one of those/);
});

test('dates that could not be true are refused', () => {
  const board = promised({ add: [promise({ by: '2027-06' })] });
  refused({ moved: [{ id: 'p1', to: '2027-12', said: '2023-01-15', source: ['call24'] }] }, board, /"said" is 2023-01-15, before the promise itself was made/);
  refused({ results: [{ id: 'p1', happened: 'missed', on: '2026-12', result: 'it is nowhere near', source: ['call24'] }] }, board, /is due by the end of Jun 2027, which has not passed/);
  const due = promised({ add: [promise({ by: '2026-12' })] });
  refused({ results: [{ id: 'p1', happened: 'missed', on: '2026-12', result: 'it is nowhere near', source: ['call24'] }] }, due, /is due by the end of Dec 2026, which has not passed/);
  refused({ add: [promise({ said: '2024-02-31' })] }, brightleaf(), /"said" must be when it was said/);
  const past = promised({ add: [promise({ label: 'Open the Pune warehouse', by: '2025-09' })] });
  refused({ moved: [{ id: 'p1', to: '2026-01', said: '2026-06-15', source: ['call24'] }] }, past, /the new date \(2026-01\) is before the day it was given/);
  has(planPromises({ results: [{ id: 'p1', happened: 'done', on: '2026-05', result: 'the warehouse opened', source: ['call24'] }] }, past, { today: TODAY }).warnings, /the document cited is dated 2024-05-20, before that/);
});

// ---- What is outside its control --------------------------------------------------------------------

const force = (extra = {}) => ({ kind: 'tariffs', label: 'US tax on imported tea', now: 'The United States now adds a tax of 20 in every 100 to tea packed abroad.', since: '2025-04', source: ['call24'], touches: [{ map: 'money', node: 'sales', effect: 'hurts', how: 'Its packs cost American shops more, so they order fewer.' }], ...extra });
function forced(input, board = brightleaf(), today = TODAY) {
  const plan = planForces(input, board, { today });
  assert.deepEqual(plan.errors, []);
  putSources(board, input.sources);
  board.forces = plan.forces;
  return board;
}

test('the map counts pushes and places separately, and says both', () => {
  const two = forced({ add: [force(), force({ kind: 'rules', label: 'New rules on tea imports', now: 'Tea brought in from abroad must now be tested at the port before it is sold.' })] });
  const map = drawn(forcesMap(two, TODAY), two);
  assert.match(map.summary, /^Two things outside its control make two pushes on one place on this board: both hurt\./);
  assert.deepEqual([box(map, 'sum').value, box(map, 'sum').sub, map.nodes.filter((n) => n.kind === 'place').length], ['2 hurt', 'on one place', 1]);
  lacks(wordsOf(map), /hurt in two places|2 places hurt/);
  const one = forced({ add: [force()] });
  assert.match(drawn(forcesMap(one, TODAY), one).summary, /^One thing outside its control makes one push on one place on this board: it hurts\./);
});

test('what could not be confirmed is said to be so wherever the forces are summed up, until a document is given', () => {
  const board = forced({ add: [force(), force({ kind: 'currency', label: 'A weaker rupee', now: 'The rupee is widely said to have lost ground against the dollar this year.', source: undefined, basis: 'unverified', touches: [{ map: 'money', node: 'sales', effect: 'helps', how: 'Each dollar earned abroad turns into more rupees.' }] })] });
  const plan = planForces({ add: [force({ label: 'A port strike', now: 'Dock workers are widely said to be planning a strike next month.', source: undefined, basis: 'unverified' })] }, board, { today: TODAY });
  assert.match(plan.moves.map((m) => `${m.what}:${m.unsure}`).join(), /new:true/, 'a new one that is not confirmed is announced as that');
  const map = drawn(forcesMap(board, TODAY), board);
  for (const text of [map.summary, box(map, 'sum').detail, step(map, 'What it does not decide')]) assert.match(text, /One of these is not confirmed\./);
  forced({ update: [{ id: 'f2', source: ['ar25'] }] }, board);
  assert.equal(board.forces[1].basis, 'reported', 'a document given later confirms it');
  lacks(drawn(forcesMap(board, TODAY), board).summary, /not confirmed/);
});

test('a force keeps pointing at what it was pointed at, and says so when that is gone', () => {
  const board = brightleaf();
  putNumbers(board, { figures: [yearly('cash-ops', { '2025-03': 300 }), yearly('capex', { '2025-03': 120 })] });
  board.debt = { unit: 'Rs crore', asOf: '2025-03', source: ['ar25'], due: [{ by: '2026-03', amount: 50, what: 'Bank loan from Sample Bank' }, { by: '2029-03', amount: 100, what: 'Ten-year bond' }] };
  board.maps.push({ ...debtMap(board).map, tool: 'debt' });
  forced({ add: [force({ kind: 'rates', label: 'Dearer bank loans', now: 'The central bank has raised what it charges banks twice this year.', touches: [{ map: 'debt', node: 'due-2026-03', effect: 'hurts', how: 'This bank loan floats with the central bank rate, so its interest bill rises.' }] })] }, board);
  assert.equal(drawn(forcesMap(board, TODAY), board).nodes.find((n) => n.kind === 'place').label, 'Bank loan from Sample Bank');
  // The bank loan is repaid and drops off the list. The force must not slide onto the bond that is now first.
  board.debt = { ...board.debt, due: [{ by: '2029-03', amount: 100, what: 'Ten-year bond' }, { by: '2031-03', amount: 80, what: 'Fixed-rate loan for the plant' }] };
  board.maps[board.maps.findIndex((m) => m.id === 'debt')] = { ...debtMap(board).map, tool: 'debt' };
  has(runChecks(board, TODAY).issues.map((i) => i.text), /"Dearer bank loans" points at a box that is no longer on the Debt map/);
  const adrift = drawn(forcesMap(board, TODAY), board);
  assert.match(adrift.summary, /^One thing outside its control no longer points at anything on this board\.$/);
  assert.match(wordsOf(adrift), /Where it landed is gone/);
  lacks(wordsOf(adrift), /Ten-year bond|touches a real box or link/);
});

test('a force cannot touch a link that joins the investor\'s own view, and one limit on places holds by every route', () => {
  const withView = brightleaf();
  const thesis = withView.maps.find((m) => m.id === 'thesis');
  thesis.nodes.push({ id: 'v1', kind: 'yours', col: 3, label: 'Packs matter, not cafes', sub: '', value: '', source: [], basis: 'investor', detail: 'I think packs matter, not cafes.' });
  thesis.edges.push({ id: `${thesis.nodes[0].id}>v1`, from: thesis.nodes[0].id, to: 'v1', kind: 'flow', label: '', weight: null, detail: '', source: [], basis: '' });
  has(planForces({ add: [force({ touches: [{ map: 'thesis', edge: `${thesis.nodes[0].id}>v1`, effect: 'hurts', how: 'It makes the view harder to hold.' }] })] }, withView, { today: TODAY }).errors, /that link joins the investor's own view/);
  const board = brightleaf();
  const spots = board.maps.flatMap((m) => m.nodes.map((n) => ({ map: m.id, node: n.id })));
  const many = (each) => ({ add: Array.from({ length: 4 }, (_, i) => force({ label: `Force number ${i}`, touches: Array.from({ length: each }, (_x, j) => ({ ...spots[i * 6 + j], effect: 'hurts', how: 'It changes what this part of the business costs.' })) })) });
  has(planForces(many(5), board, { today: TODAY }).errors, /That makes 20 pushes in all \(one force on one place\), and 18 is as many as are kept/);
  assert.notEqual(placeId({ map: 'money', edge: 'sales>profit' }), placeId({ map: 'money', node: 'sales-profit' }), 'a link and a box never share an id');
});

test('what a force rests on is called old when it is, whether its document has a full date, a year, or none', () => {
  const dated = (date, today) => { const b = brightleaf(); const s = b.sources.find((x) => x.id === 'call24'); if (date === null) delete s.date; else s.date = date; const p = planForces({ add: [force()] }, b, { today: TODAY }); assert.deepEqual(p.errors, []); b.forces = p.forces; return runChecks(b, new Date(today)).forces[0]; };
  assert.equal(dated('2026', '2026-07-01T12:00:00').old, false, 'a year alone is taken as its end, not its start');
  assert.deepEqual([dated('2025', '2026-07-01T12:00:00').old, dated('2025', '2026-07-01T12:00:00').oldWhy], [true, 'rests on a document from 2025']);
  // With no date on the document, it goes by when it was last recorded: here, December 2026.
  assert.equal(dated(null, '2027-03-01T12:00:00').old, false);
  const undated = dated(null, '2027-08-01T12:00:00');
  assert.deepEqual([undated.old, undated.oldWhy], [true, 'was last looked at in Dec 2026, and its document carries no date']);
});

// ---- The server keeps its maps in step ------------------------------------------------------------

const s = sandbox(4950);
before(() => s.start());
after(() => s.stop());

test('through the real tool: new numbers that settle a promise are announced by name, and maps follow each other', async () => {
  await s.ok(['numbers', '-'], { figures: [yearly('cash-ops', { '2025-03': 300 }), yearly('capex', { '2025-03': 120 })] });
  const call = { id: 'call24', title: 'Results call, May 2024 (sample)', url: 'https://example.com/call24', type: 'company', date: '2024-05-20' };
  await s.ok(['promises', '-'], { sources: [call], add: [promise({ label: 'Sales past Rs 2,700 crore', what: 'Take yearly sales past Rs 2,700 crore.', by: '2026-03', test: { measure: 'sales', atLeast: 2700 } })] });
  assert.match(await s.ok(['numbers', '-'], { figures: [yearly('sales', { '2026-03': 2750 })] }), /The promise "Sales past Rs 2,700 crore" went from .* to kept on time\./);
  // A force on a loan follows the Debt map when its loans change, without waiting to be asked.
  const debt = (due) => ({ unit: 'Rs crore', asOf: '2025-03', source: ['ar25'], due });
  await s.ok(['debt', '-'], debt([{ by: '2026-03', amount: 50, what: 'Bank loan from Sample Bank' }, { by: '2029-03', amount: 100, what: 'Ten-year bond' }]));
  await s.ok(['forces', '-'], { add: [force({ kind: 'rates', label: 'Dearer bank loans', now: 'The central bank has raised what it charges banks twice this year.', touches: [{ map: 'debt', node: 'due-2026-03', effect: 'hurts', how: 'This bank loan floats with the central bank rate, so its interest bill rises.' }] })] });
  await s.ok(['debt', '-'], debt([{ by: '2029-03', amount: 100, what: 'Ten-year bond' }, { by: '2031-03', amount: 80, what: 'Fixed-rate loan for the plant' }]));
  const forces = (await s.state()).board.maps.find((m) => m.id === 'forces');
  assert.match(forces.summary, /no longer points at anything on this board/, 'redrawn at once, and not left showing a loan that has gone');
  // Spending typed with its minus sign is refused at the door, with what to do about it.
  await s.refused(['numbers', '-'], { figures: [yearly('capex', { '2026-03': -95 })] }, /leave the sign off/);
});
