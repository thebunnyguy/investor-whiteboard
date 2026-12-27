// One test for each fault the fresh review of version 0.4.0 found in the sums, the maps and the records (December 2026).
// What it found in the tool and the page is in tool.test.mjs. Run with: npm test
// Everything here is about Brightleaf Tea, the made-up company. None of the figures is real.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runChecks } from '../skills/whiteboard/scripts/lib/change.mjs';
import { cashMap, debtMap, forcesMap, plainAssume, priceMap, promisesMap, valueMap } from '../skills/whiteboard/scripts/lib/draw.mjs';
import { forceRows, planForces } from '../skills/whiteboard/scripts/lib/forces.mjs';
import { putMap, putSources } from '../skills/whiteboard/scripts/lib/model.mjs';
import { inShort, planPromises, promiseMoved, promiseMoves, promiseRows, tally } from '../skills/whiteboard/scripts/lib/promises.mjs';
import { auditNumbers, cashBridge, checkNumbers, latestTwelve, pastGrowth, priceNeeds, series, valueCases } from '../skills/whiteboard/scripts/lib/sums.mjs';
import { ASSUMED, NUMBERS, brightleaf, point, putNumbers, toolCheck, wordsOf, yearly } from './brightleaf.mjs';

const TODAY = new Date('2026-12-15T12:00:00');
const on = (day) => new Date(`${day}T12:00:00`);
const box = (map, id) => map.nodes.find((n) => n.id === id);
const link = (map, from, to) => map.edges.find((e) => e.from === from && e.to === to);
const step = (map, title) => map.walkthrough.find((s) => s.title === title)?.text || '';
const has = (list, expected) => assert.ok(list.some((x) => expected.test(x)), `expected ${expected}, got: ${list.join(' / ') || 'nothing'}`);
const lacks = (text, unwanted) => assert.ok(!unwanted.test(text), `should not say ${unwanted}: ${text.match(unwanted)?.[0]}`);

function set(board, assume = ASSUMED, cases = null) {
  board.assume = Object.fromEntries(Object.entries(assume).map(([k, value]) => [k, k === 'method' ? value : { value, by: 'assistant', why: 'Set for this test.' }]));
  if (cases) board.cases = Object.fromEntries(Object.entries(cases).map(([k, s]) => [k, { set: s, by: 'assistant', why: 'What would have to happen, for this test.', said: '' }]));
  return board;
}
/** A map that is drawn and passes the same checks as any other, with nothing cut short. */
function drawn(built, board) {
  assert.deepEqual(built.errors, []);
  assert.deepEqual(toolCheck(board, built.map).errors, []);
  lacks(wordsOf(built.map), /undefined|NaN|\[object|\d\.\d{5,}|-0\b(?!\.)/);
  return built.map;
}
const priceOf = (board, value) => { series(board.figures, 'price').points[0].value = value; return board; };
/** A year of cash, with what was on hand at both ends of it. */
function cashYear(row, was, now) {
  const points = [['2024-03-31', was], ['2025-03-31', now]].filter(([, v]) => v !== undefined).map(([period, value]) => ({ period, value, source: ['ar25'] }));
  const board = brightleaf();
  board.figures = board.figures.filter((f) => f.id !== 'cash');
  return putNumbers(board, { figures: [...Object.entries(row).map(([k, v]) => yearly(k, { '2025-03': v })), ...(points.length ? [{ id: 'cash', unit: 'Rs crore', every: 'point', points }] : [])] });
}
const cashOf = (row, was, now) => { const b = cashYear(row, was, now); return drawn(cashMap(b, '2025-03'), b); };
const bank = (figures, assume) => { const b = brightleaf(); b.figures = []; putNumbers(b, { figures }); return set(b, { method: 'lender', return: 13, years: 10, after: 5, ...assume }); };

// ---- What the price needs ---------------------------------------------------------------------

test('a share price without a share count does not stop the price map: the whole company\'s price is used, and the map says what is missing', () => {
  const board = brightleaf();
  board.figures = board.figures.filter((f) => f.id !== 'shares');
  putNumbers(set(board), { figures: [point('market-value', '2025-07-01', 6000)] });
  const built = priceMap(board);
  const map = drawn(built, board);
  assert.equal(box(map, 'whole').value, 'Rs 6,000 crore');
  assert.match(box(map, 'whole').detail, /The number of shares is not in the numbers table/);
  has(built.warnings, /"price" \(a share\) but not "shares"/);
  runChecks(board, TODAY);
  // A share price from another day is not set beside it as if the two belonged together.
  series(board.figures, 'market-value').points[0].period = '2025-05-01';
  assert.equal(box(drawn(priceMap(board), board), 'price'), undefined);
});

test('"needs no growth" always says what is still assumed after those years', () => {
  const board = priceOf(set(brightleaf()), 220);
  const map = drawn(priceMap(board), board);
  assert.match(map.summary, /today's price needs no growth for 10 years: sales could shrink [\d.]+% a year, as long as they then grow 5% a year\./);
  assert.match(box(map, 'grow').detail, /as long as they then grow 5% a year\. An owner would still earn the 12% a year assumed\./);
  assert.equal(box(map, 'grow').sub, 'then 5% a year for ever');
  // The same when every rate tried earns it, for a lender, and when nothing grows afterwards.
  const every = priceOf(set(brightleaf()), 40);
  assert.match(drawn(priceMap(every), every).summary, /at every rate tried, even sales shrinking a fifth a year for 10 years, as long as they then grow 5% a year\./);
  const flat = priceOf(set(brightleaf(), { ...ASSUMED, after: 0 }), 120);
  assert.match(drawn(priceMap(flat), flat).summary, /as long as they then hold level\./);
  assert.equal(box(priceMap(flat).map, 'grow').sub, 'then level for ever');
  const lender = bank([yearly('profit', { '2024-03': 900, '2025-03': 1000 }), point('book', '2025-03-31', 5000), point('market-value', '2025-07-01', 8000)], { earns: 20 });
  assert.match(drawn(priceMap(lender), lender).summary, /profit could shrink [\d.]+% a year, as long as it then grows 5% a year\.|even profit shrinking a fifth a year for 10 years, as long as it then grows 5% a year\./);
});

test('a price that needs no faster growth is not said to need a year of it', () => {
  const board = priceOf(set(brightleaf(), { ...ASSUMED, growth: 10 }), 150);
  const map = drawn(priceMap(board), board);
  assert.deepEqual(priceNeeds(board.figures, plainAssume(board.assume)).needs.years, { none: 'already' });
  assert.equal(box(map, 'long').value, 'no years needed');
  assert.match(box(map, 'long').detail, /earned even if the faster growth never comes and sales grow 5% a year from the start/);
});

test('a lender\'s funds are the ones on the day its year ended, not the newest within three months', () => {
  const funds = (points) => ({ id: 'book', unit: 'Rs crore', every: 'point', points: points.map(([period, value]) => ({ period, value, source: ['ar25'] })) });
  const used = (points) => priceNeeds([], null) && (() => { const b = bank([yearly('profit', { '2024-12': 1450, '2025-12': 1600 }), funds(points), point('market-value', '2026-07-01', 20000)], { earns: 16 }); return priceNeeds(b.figures, plainAssume(b.assume)); })();
  const exact = used([['2025-12-31', 10000], ['2026-03-31', 10450]]);
  assert.deepEqual([exact.start.funds, exact.start.fundsDate, exact.today.earns], [10000, '2025-12-31', 16]);
  // Without that day, the nearest one; and of two as near, the one already drawn up when the year ended.
  assert.equal(used([['2025-11-30', 9900], ['2026-03-31', 10450]]).start.fundsDate, '2025-11-30');
  assert.equal(used([['2025-09-30', 9700], ['2026-03-31', 10450]]).start.fundsDate, '2025-09-30');
});

test('when what a lender earns is changed, the answer says which profit the growth is counted from', () => {
  const board = bank([yearly('profit', { '2024-03': 1440, '2025-03': 1600 }), point('book', '2025-03-31', 10000), point('market-value', '2025-07-01', 20000)], { earns: 16 });
  board.whatifs = [{ id: 'w1', label: 'If it earns less', said: 'What if it earns 12?', set: { earns: 12 }, by: 'investor', at: '' }];
  const map = drawn(priceMap(board), board);
  assert.match(box(map, 'w1').detail, /^You asked: "What if it earns 12\?"\. Changed for this case only: earned on each 100 of shareholders' funds 12\. Then .*, counted from the Rs 1,200 crore of profit a year its funds make at that rate\. The map's own answer is unchanged\.$/);
  const nudge = map.nodes.find((n) => n.id === 'if-earns');
  if (nudge) assert.match(nudge.detail, /counted from Rs 1,400 crore of profit a year and not Rs 1,600 crore/);
});

test('a thin margin is tested as well, by a step no larger than a quarter of it', () => {
  const board = priceOf(set(brightleaf(), { ...ASSUMED, margin: 2.2, invest: 5 }), 80);
  const { sens } = priceNeeds(board.figures, plainAssume(board.assume));
  assert.deepEqual(sens.filter((x) => x.key === 'margin').map((x) => [x.from, x.to]), [[2.2, 1.6]]);
  const usual = priceNeeds(brightleaf().figures, ASSUMED).sens.find((x) => x.key === 'margin');
  assert.deepEqual([usual.from, usual.to], [16, 14], 'an ordinary margin is still tested by two');
});

test('the price for each 1 of profit is marked an estimate when the profit under it is one', () => {
  const board = putNumbers(set(brightleaf()), { figures: [{ id: 'profit', points: [{ period: '2026-03', value: 310, basis: 'estimate', note: 'Four quarters added up.' }] }] });
  assert.equal(box(drawn(priceMap(board), board), 'mult').basis, 'estimate');
  assert.equal(box(priceMap(set(brightleaf())).map, 'mult').basis, 'worked');
});

test('the growth record goes by financial years, and the latest twelve months are said beside it', () => {
  const board = putNumbers(set(brightleaf()), { figures: [yearly('sales', { '2024-09': 2290, '2025-09': 2500 })] });
  const s = series(board.figures, 'sales');
  assert.deepEqual(pastGrowth(s).map((g) => [g.years, g.to]), pastGrowth(series(brightleaf().figures, 'sales')).map((g) => [g.years, g.to]));
  assert.deepEqual(latestTwelve(s), { to: '2025-09', rate: 9.2 });
  assert.match(box(drawn(priceMap(board), board), 'did').detail, /In the twelve months to Sep 2025, sales grew 9\.2% against the twelve months before them\./);
});

test('a fall in the latest year is never cut short, and a long question never pushes its own answer out', () => {
  const fell = set(brightleaf({ ...NUMBERS, figures: NUMBERS.figures.map((f) => (f.id === 'sales' ? yearly('sales', { '2024-03': 2775, '2025-03': 2400 }) : f)) }));
  assert.equal(box(drawn(priceMap(fell), fell), 'did').value, 'fell 13.5% in the year');
  const asked = set(brightleaf());
  asked.whatifs = [{ id: 'w1', label: 'If it grows 15% a year', said: `${'What if '.repeat(28)}it grows?`, set: { growth: 15 }, by: 'investor', at: '' }];
  const { detail } = box(drawn(priceMap(asked), asked), 'w1');
  assert.match(detail, /…"\. Growth is what this map works out, so the question is turned round: if sales grew 15% a year, it would need to keep [\d.]+ of every 100, against the 16 assumed\. The map's own answer is unchanged\.$/);
  // Every assumption changed at once still leaves room for the answer.
  asked.whatifs = [{ id: 'w1', label: 'Everything changed', said: 'What if all of it changes? '.repeat(9), set: { return: 13, years: 12, after: 4, margin: 18, tax: 22, invest: 35 }, by: 'investor', at: '' }];
  assert.match(box(drawn(priceMap(asked), asked), 'w1').detail, /Then the growth needed moves from [\d.]+% to [\d.]+% a year\. The map's own answer is unchanged\.$/);
});

test('cash and loans from two different days are said to be', () => {
  const cases = { careful: { growth: 5, margin: 13 }, middle: { growth: 9 }, hopeful: { growth: 13, margin: 17 } };
  const board = putNumbers(set(brightleaf(), ASSUMED, cases), { figures: [point('cash', '2025-09-30', 420)] });
  assert.match(box(drawn(priceMap(board), board), 'biz').detail, /The cash is as of 30 Sep 2025, the loans as of 31 Mar 2025\./);
  assert.match(box(drawn(valueMap(board), board), 'price').detail, /The cash is as of 30 Sep 2025, the loans as of 31 Mar 2025\./);
  lacks(box(priceMap(set(brightleaf())).map, 'biz').detail, /as of/);
});

test('a case in which the business itself is worth less than nothing does not say its loans are larger than its cash when they are not', () => {
  const costly = { ...ASSUMED, margin: 3, invest: 200, after: 2 };
  const cases = { careful: { growth: 14 }, middle: { growth: 12 }, hopeful: { growth: 1, margin: 9 } };
  const board = set(brightleaf(), costly, cases);
  const r = valueCases(board.figures, plainAssume(board.assume), { careful: cases.careful, middle: cases.middle, hopeful: cases.hopeful });
  assert.deepEqual(r.errors, []);
  for (const c of r.cases.filter((x) => x.nothing && x.business <= 0)) {
    const text = box(drawn(valueMap(board), board), `${c.key}-worth`).detail;
    lacks(text, /its loans \([^)]*\) are more than/);
    assert.match(text, /the business itself comes to less than nothing today/);
  }
  assert.ok(r.cases.some((x) => x.nothing && x.business <= 0), 'the test needs such a case');
});

// ---- Profit to cash ---------------------------------------------------------------------------

test('money raised fills the gap first, then pays for the rest, and nothing flows out of a shortfall', () => {
  const map = cashOf({ profit: 288, 'cash-ops': 240, capex: 600, 'interest-paid': 45, dividends: 20, 'debt-raised': 500 }, 220, 295);
  assert.deepEqual(map.edges.filter((e) => e.from === 'left'), []);
  assert.deepEqual(map.edges.filter((e) => e.from === 'debt-raised').map((e) => [e.to, e.label, e.detail.match(/^Rs [\d,]+ crore(?: of the Rs [\d,]+ crore)?/)[0]]), [
    ['left', 'filled the gap', 'Rs 360 crore of the Rs 500 crore'],
    ['interest-paid', 'helped pay for', 'Rs 45 crore of the Rs 500 crore'],
    ['dividends', 'helped pay for', 'Rs 20 crore of the Rs 500 crore'],
    ['kept', 'the rest went into its cash', 'Rs 75 crore of the Rs 500 crore']
  ]);
});

test('every link on Profit to cash carries only its own part, whatever the year looked like', () => {
  const amount = (e) => Number(e.detail.match(/Rs ([\d,]+) crore/)[1].replace(/,/g, ''));
  let seed = 7;
  const some = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const kinds = new Set();
  for (let i = 0; i < 400; i++) {
    const row = { profit: 50 + some(400), 'cash-ops': 100 + some(500), capex: some(700) };
    for (const id of ['acquisitions', 'dividends', 'buybacks', 'debt-repaid', 'interest-paid', 'debt-raised', 'shares-issued']) if (some(3)) row[id] = some(300);
    const r = cashBridge(cashYear(row).figures, '2025-03');
    const map = cashMap(cashYear(row), '2025-03').map;
    const into = (id) => map.edges.filter((e) => e.to === id && e.from !== 'ops' && e.detail);
    const outOf = (id) => map.edges.filter((e) => e.from === id && e.detail);
    const sum = (es) => es.reduce((t, e) => t + amount(e), 0);
    kinds.add(`${r.left < 0 ? 'short' : 'left'}/${r.kept < 0 ? 'gap' : 'kept'}/${r.raised.length ? 'raised' : 'own'}`);
    if (r.left <= 0) assert.deepEqual(outOf('left'), [], JSON.stringify(row));
    for (const x of r.raised) assert.equal(sum(outOf(x.id)), x.value, `all of ${x.id} goes somewhere, once: ${JSON.stringify(row)}`);
    if (r.kept > 0) assert.equal(sum(into('kept')), r.kept, `what is left is what came in to it: ${JSON.stringify(row)}`);
    if (r.kept < 0) assert.equal(sum(outOf('kept')), -r.kept, `savings pay for exactly what was short: ${JSON.stringify(row)}`);
    if (r.left < 0) assert.equal(sum(into('left')), -r.left, `the gap is filled, and no more: ${JSON.stringify(row)}`);
  }
  assert.ok(kinds.size >= 7, `every kind of year is tried: ${[...kinds].join(', ')}`);
});

test('a share of the cash left over is only given when that cash covered everything, and money is only said to go into its cash when it did', () => {
  // 180 left over, 150 paid out: 30 of it stays, and the 100 borrowed is on top.
  const covered = cashOf({ 'cash-ops': 300, capex: 120, dividends: 60, 'debt-repaid': 90, 'debt-raised': 100 }, 170, 300);
  assert.match(link(covered, 'left', 'kept').detail, /^Rs 30 crore: 10 of every 100 of the cash the business produced, and 16\.7 of every 100 of the cash left over\.$/);
  assert.equal(link(covered, 'debt-raised', 'kept').label, 'went into its cash');
  // 40 left over, 130 paid out: no share of 40 can be 325 of every 100.
  const beyond = cashOf({ 'cash-ops': 300, capex: 260, dividends: 130 }, 390, 300);
  assert.equal(link(beyond, 'left', 'dividends').detail, 'Rs 130 crore: 43.3 of every 100 of the cash the business produced.');
  // The cash on hand fell, so nothing is said to have gone into it.
  const fell = cashOf({ 'cash-ops': 300, capex: 120, dividends: 60, 'debt-raised': 100 }, 320, 300);
  assert.equal(link(fell, 'debt-raised', 'kept').label, 'adds to what is left');
});

test('the map only looks for interest where the accounts show it apart, and never explains a gap by selling what the cash already counts', () => {
  const dollars = (row, was, now) => { const b = brightleaf(); b.figures = []; return putNumbers(b, { figures: [...Object.entries(row).map(([id, value]) => ({ id, unit: '$ million', every: 'year', points: [{ period: '2025-09', value, source: ['ar25'] }] })), { id: 'cash', unit: '$ million', every: 'point', points: [{ period: '2024-09-30', value: was, source: ['ar25'] }, { period: '2025-09-30', value: now, source: ['ar25'] }] }] }); };
  const row = { profit: 100, 'cash-ops': 110, capex: 12, dividends: 15, buybacks: 60, 'debt-repaid': 11, acquisitions: 0 };
  const down = dollars(row, 65, 55);
  lacks(box(drawn(cashMap(down, '2025-09'), down), 'kept').detail, /interest/);
  assert.match(box(cashOf({ 'cash-ops': 300, capex: 120, dividends: 60, buybacks: 0, 'debt-repaid': 0, acquisitions: 0 }, 300, 320), 'kept').detail, /such as interest paid, which the numbers table does not have for this year/);
  // More cash than the boxes explain, after buying a business. New loans were recorded as none, so they are not suggested either.
  const bought = dollars({ ...row, acquisitions: 60, 'debt-raised': 0, 'shares-issued': 5 }, 65, 95);
  const { detail } = box(drawn(cashMap(bought, '2025-09'), bought), 'kept');
  assert.match(detail, /came from things this map does not show, such as cash and investments that came with a business it bought, gains on its investments or currency moves\./);
  lacks(detail, /investments sold|new loans|new shares/);
  has(cashBridge(bought.figures, '2025-09').notes.concat(cashBridge(dollars({ ...row, profit: 20 }, 65, 60).figures, '2025-09').notes), /staff paid in shares, and customers who pay in advance/);
});

test('where the rest went is told in whole sentences, whatever the number of payouts', () => {
  const map = cashOf({ profit: 9800, 'cash-ops': 12400, capex: 6100, acquisitions: 2300, dividends: 1450, buybacks: 1200, 'debt-repaid': 3400, 'interest-paid': 980, 'debt-raised': 7900, 'shares-issued': 1100 }, 5200, 6900);
  const text = step(map, 'Where the rest went');
  assert.match(text, /^Rs 3,400 crore repaid loans; four smaller payments are on the map\. It also took in Rs 7,900 crore from new loans and Rs 1,100 crore from selling new shares\. .*\.$/);
  lacks(text, /…/);
});

test('a payout with the wrong sign is named on the map, and is not listed as missing', () => {
  const board = cashYear({ 'cash-ops': 300, capex: 120, dividends: 60 }, 250, 300);
  series(board.figures, 'dividends').points[0].value = -60;
  const built = cashMap(board, '2025-03');
  const { detail } = box(drawn(built, board), 'kept');
  assert.match(detail, /The figure in the numbers table for dividends has the wrong sign, so it is left out until it is put right\./);
  lacks(detail, /such as dividends|…/);
  assert.deepEqual(cashBridge(board.figures, '2025-03').wrong, ['dividends']);
});

test('paying shareholders more than was left is put down to savings, loans or new shares', () => {
  has(cashBridge(cashYear({ 'cash-ops': 160, capex: 120, dividends: 130, 'shares-issued': 150 }, 240, 300).figures, '2025-03').notes, /came from its savings, new borrowing or new shares\.$/);
});

// ---- Debt -------------------------------------------------------------------------------------

const owing = (due, figures = [], extra = {}) => { const b = brightleaf(); b.debt = { unit: 'Rs crore', asOf: '2025-03', source: ['ar25'], due, ...extra }; return figures.length ? putNumbers(b, { figures }) : b; };

test('a loan the cash does not cover is not said to need new borrowing when nobody knows what the business brings in', () => {
  const board = owing([{ by: '2026-03', amount: 500, what: 'Bank loan' }]);
  const map = drawn(debtMap(board), board);
  assert.match(map.summary, /needs more than its cash; the rest is not known yet\.$/);
  assert.match(box(map, 'due-2026-03').detail, /The cash on hand does not cover it\. Whether the business produces enough to pay the rest is not known/);
  assert.equal(box(map, 'due-2026-03').kind, 'question');
  assert.equal(box(map, 'business').sub, 'not in the numbers yet');
  assert.equal(box(map, 'gap'), undefined);
  // Once it is there, the map says which it is.
  const known = owing([{ by: '2026-03', amount: 500, what: 'Bank loan' }], [yearly('cash-ops', { '2025-03': 100 }), yearly('capex', { '2025-03': 40 })]);
  assert.match(drawn(debtMap(known), known).summary, /needs new borrowing\.$/);
});

test('loans are added up exactly, and a figure with the wrong sign is named', () => {
  const board = owing([{ by: '2026-03', amount: 1.1, what: 'Loan A' }, { by: '2027-03', amount: 2.2, what: 'Loan B' }], [point('cash', '2025-03-31', 3.3)]);
  assert.match(drawn(debtMap(board), board).summary, /Cash on hand covers every repayment shown\.$/);
  const turned = owing([{ by: '2026-03', amount: 100, what: 'Bank loan' }], [yearly('cash-ops', { '2025-03': 300 }), yearly('capex', { '2025-03': 120 }), yearly('interest-paid', { '2025-03': 20 })]);
  for (const id of ['capex', 'interest-paid']) series(turned.figures, id).points[0].value *= -1;
  assert.match(box(drawn(debtMap(turned), turned), 'business').detail, /is in the numbers table with the wrong sign, so nothing has been taken off for it.*The interest it paid is in the numbers table with the wrong sign, so it is not taken off either\./);
});

test('the Debt map is checked against the numbers table on the same day, not against another year\'s figure', () => {
  const checked = (points) => {
    const board = owing([{ by: '2026-03', amount: 150, what: 'Bank loan' }], [yearly('cash-ops', { '2025-03': 300 }), yearly('capex', { '2025-03': 120 })]);
    board.figures = board.figures.filter((f) => f.id !== 'debt');
    putNumbers(board, { figures: [{ id: 'debt', unit: 'Rs crore', every: 'point', points: points.map(([period, value]) => ({ period, value, source: ['ar25'] })) }] });
    putMap(board, debtMap(board).map, { tool: 'debt' });
    return runChecks(board, TODAY).issues.filter((i) => /Debt map/.test(i.text)).map((i) => `${i.level}: ${i.text}`);
  };
  assert.deepEqual(checked([['2025-03-31', 150]]), []);
  has(checked([['2025-03-31', 120]]), /^conflict: The Debt map lists Rs 150 crore owed, more than the Rs 120 crore/);
  // It has since repaid some. That is news for the map, not a disagreement.
  const newer = checked([['2025-03-31', 150], ['2025-09-30', 120]]);
  assert.equal(newer.length, 1);
  assert.match(newer[0], /^old: The Debt map is as of Mar 2025\. The numbers table has a newer figure for its loans: Rs 120 crore \(30 Sep 2025\)\./);
  const older = checked([['2024-03-31', 90]]);
  assert.equal(older.length, 1);
  assert.match(older[0], /^old: The Debt map is as of Mar 2025, but the newest figure for its loans in the numbers table is from 31 Mar 2024\./);
});

// ---- The numbers table ------------------------------------------------------------------------

test('a period is over only when its last day has come', () => {
  const check = (every, period, today) => checkNumbers({ figures: [{ ...yearly('sales', {}), ...(every === 'year' ? {} : { id: 'sales-q', name: 'Sales, each quarter' }), every, points: [{ period, value: 3000, source: ['ar25'] }] }] }, brightleaf(), on(today)).errors;
  has(check('year', '2026-12', '2026-12-10'), /2026-12 has not ended yet/);
  assert.deepEqual(check('year', '2026-12', '2026-12-31'), []);
  has(check('quarter', '2026-12', '2026-12-30'), /has not ended yet/);
  assert.deepEqual(check('quarter', '2026-11', '2026-12-01'), []);
  // A level can be read on any day of the month, and on no day that has not come.
  const level = (period, today) => checkNumbers({ figures: [point('cash', period, 400)] }, brightleaf(), on(today)).errors;
  assert.deepEqual(level('2026-12', '2026-12-10'), []);
  has(level('2026-12-20', '2026-12-10'), /has not ended yet/);
  // One already in the table is pointed out as well.
  const board = brightleaf();
  series(board.figures, 'sales').points.push({ period: '2026-12', value: 3000, source: ['ar25'], basis: 'reported' });
  has(auditNumbers(board.figures, on('2026-12-10')), /2026-12, which has not ended yet/);
});

test('a box beside a line may show the newest twelve months or the year the line goes by, in any scale, and below zero', () => {
  const said = (box2, figures, line) => {
    const board = putNumbers(brightleaf(), { figures });
    board.lines = [{ id: 'l1', map: 'money', by: 'assistant', means: 'Demand is falling.', at: '', ...line }];
    Object.assign(board.maps.find((m) => m.id === 'money').nodes.find((n) => n.id === line.node), box2);
    return runChecks(board, TODAY).issues.filter((i) => /newest reading/.test(i.text)).map((i) => i.text);
  };
  const sales = { measure: 'sales', when: 'below', level: 2000, runs: 2, node: 'sales' };
  const twelve = [yearly('sales', { '2025-09': 2500 })];
  assert.deepEqual(said({ value: 'Rs 2,500 crore' }, twelve, sales), [], 'the newest twelve months');
  assert.deepEqual(said({ value: 'Rs 2,400 crore' }, twelve, sales), [], 'the last financial year, which the line goes by');
  has(said({ value: 'Rs 1,900 crore' }, twelve, sales), /but the newest reading in the numbers table is Rs 2,500 crore \(twelve months to Sep 2025\)/);
  assert.deepEqual(said({ value: 'Rs 25 billion' }, twelve, sales), [], 'the same amount in another scale');
  assert.deepEqual(said({ value: 'Rs 2.4 lakh crore' }, [yearly('sales', { '2025-03': 240000 })], sales), [], 'a lakh of crores');
  const profit = { measure: 'profit', when: 'below', level: -100, runs: 1, node: 'profit' };
  const loss = [yearly('profit', { '2025-03': -50 })];
  for (const value of ['minus Rs 50 crore', 'a loss of Rs 50 crore', '-Rs 50 crore']) assert.deepEqual(said({ value }, loss, profit), [], value);
  assert.deepEqual(said({ value: 'Rs 50 crore', label: 'Loss after tax' }, loss, profit), []);
  has(said({ value: 'Rs 50 crore' }, loss, profit), /minus Rs 50 crore/);
});

// ---- Promises ---------------------------------------------------------------------------------

const promise = (extra = {}) => ({ label: 'New packing plant running', what: 'Have the new packing plant working and shipping.', said: '2024-05-20', by: '2025-12', source: ['call24'], ...extra });
const LATER_CALL = { id: 'later', title: 'A later call (sample)', url: 'https://example.com/later', type: 'company', date: '2026-11-12' };
const target = (extra = {}) => promise({ label: 'Sales past Rs 2,700 crore', what: 'Take yearly sales past Rs 2,700 crore.', by: '2026-03', test: { measure: 'sales', atLeast: 2700 }, ...extra });
const to = (by) => [{ to: by, said: '2025-11-20', why: 'Leaf prices rose.', source: ['call24'] }];
/** Puts changes to the promises on a board the way the tool does. */
function record(board, input, today = TODAY) {
  putSources(board, [LATER_CALL]);
  const plan = planPromises(input, board, { today });
  assert.deepEqual(plan.errors, []);
  board.promises = plan.promises;
  return plan;
}
const stands = (board, today = TODAY) => { const r = promiseRows(board, today)[0]; return [r.state, r.text, inShort(r)]; };

test('a figure that is missing is never taken as one that fell short', () => {
  const late = on('2027-07-15');
  // It got there by the new date. The figure for the first date is not there, so it stands as pushed back: not "not kept", and not "late".
  const reached = brightleaf();
  putNumbers(reached, { figures: [yearly('sales', { '2027-03': 2900 })] });
  record(reached, { add: [target({ moved: to('2027-03') })] }, late);
  const [state, text, short] = stands(reached, late);
  assert.equal(state, 'moved');
  assert.match(text, /It had reached Rs 2,900 crore in the year to Mar 2027\. The reported figure for the year to Mar 2026 is not in the numbers table, so it cannot be said whether it got there in time\.$/);
  assert.equal(short, '"Sales past Rs 2,700 crore" was pushed back to Mar 2027, and had reached Rs 2,900 crore by Mar 2027.');
  // It fell short by the new date, with the first figure missing: still not known, and said so.
  const fell = brightleaf();
  putNumbers(fell, { figures: [yearly('sales', { '2027-03': 2600 })] });
  record(fell, { add: [target({ moved: to('2027-03') })] }, late);
  assert.equal(stands(fell, late)[0], 'moved');
  assert.match(stands(fell, late)[1], /For the year to Mar 2027, the later date, it came to Rs 2,600 crore\. The reported figure for the year to Mar 2026 is not in the numbers table/);
  // Both figures there, and both short: not kept.
  putNumbers(fell, { figures: [yearly('sales', { '2026-03': 2500 })] });
  assert.equal(stands(fell, late)[0], 'missed');
});

test('"by" a date is not kept only when every period up to that date is there and none reached it', () => {
  const income = (points) => ({ id: 'income-q', name: 'Total income, each quarter', unit: 'Rs crore', every: 'quarter', points: points.map(([period, value]) => ({ period, value, source: ['ar25'] })) });
  const by = (points, extra = {}, today = on('2027-07-01')) => {
    const board = putNumbers(brightleaf(), { figures: [income(points)] });
    record(board, { add: [promise({ label: 'Income past Rs 900 crore a quarter', what: 'Take total income past Rs 900 crore in a quarter.', said: '2026-08-10', by: '2027-03', test: { measure: 'income-q', atLeast: 900, when: 'by' }, ...extra })] }, today);
    return stands(board, today);
  };
  const [state, text] = by([['2026-09', 878], ['2027-03', 895]]);
  assert.equal(state, 'silent');
  assert.match(text, /Jan-Mar 2027 came to Rs 895 crore\. The reported figure for Oct-Dec 2026 is not in the numbers table, so it cannot be said whether it got there in time\.$/);
  assert.equal(by([['2026-09', 878], ['2026-12', 890], ['2027-03', 895]])[0], 'missed');
  assert.equal(by([['2026-09', 878], ['2026-12', 905], ['2027-03', 895]])[0], 'kept');
  // The same for a later date they moved it to.
  const moved = [{ to: '2027-06', said: '2027-02-10', why: 'A dry winter.', source: ['call24'] }];
  assert.equal(by([['2026-09', 878], ['2026-12', 890], ['2027-03', 895], ['2027-06', 896]], { moved }, on('2027-09-01'))[0], 'missed');
  assert.equal(by([['2026-09', 878], ['2026-12', 890], ['2027-06', 896]], { moved }, on('2027-09-01'))[0], 'moved');
});

test('a level that can be read on any day is settled when its month is over, and "by" a month is met on any day of it', () => {
  const loans = (points, today, when) => {
    const board = brightleaf();
    board.figures = board.figures.filter((f) => f.id !== 'debt');
    putNumbers(board, { figures: [{ id: 'debt', unit: 'Rs crore', every: 'point', points: points.map(([period, value]) => ({ period, value, source: ['ar25'] })) }] });
    record(board, { add: [promise({ label: 'Loans below Rs 200 crore', what: 'Bring its loans below Rs 200 crore.', by: '2026-03', test: { measure: 'debt', atMost: 200, ...(when ? { when } : {}) } })] }, on(today));
    return stands(board, on(today));
  };
  const [state, text] = loans([['2026-03-05', 250]], '2026-03-10');
  assert.equal(state, 'waiting');
  assert.match(text, /On 5 Mar 2026 it stood at Rs 250 crore\. Mar 2026 is not over yet, so that does not settle it\.$/);
  assert.equal(loans([['2026-03-05', 190]], '2026-03-10')[0], 'waiting', 'met on the 5th, and not yet the figure for the date');
  assert.equal(loans([['2026-03-31', 250]], '2026-03-31')[0], 'missed', 'the last day is the date');
  assert.equal(loans([['2026-03-05', 250]], '2026-04-02')[0], 'missed', 'the month is over');
  assert.equal(loans([['2026-03-05', 190], ['2026-03-31', 210]], '2026-04-02')[0], 'missed', '"at" goes by the newest reading in the month');
  assert.equal(loans([['2026-03-05', 190], ['2026-03-31', 210]], '2026-04-02', 'by')[0], 'kept', '"by" is met on the day it is reached');
});

test('what they gave up stands as given up, with the figure beside it, unless the figure got there or had already fallen short', () => {
  const board = brightleaf();
  putNumbers(board, { figures: [yearly('sales', { '2026-03': 2600 })] });
  record(board, { add: [target({ moved: to('2028-03') })] });
  assert.equal(stands(board)[0], 'moved');
  const plan = record(board, { results: [{ id: 'p1', happened: 'dropped', on: '2026-10', result: 'they gave the target up', source: ['later'] }] });
  const [state, text] = stands(board);
  assert.equal(state, 'dropped');
  assert.equal(text, 'They gave it up in Oct 2026: they gave the target up. The promise was at least Rs 2,700 crore for the year to Mar 2026. The year to Mar 2026 came to Rs 2,600 crore.');
  assert.match(plan.moves.map(promiseMoved).join(' '), /went from pushed back to dropped/, 'it is told as news');
  // It had already fallen short on its date when they gave it up: that is "not kept", and the giving up is told after it.
  const after = putNumbers(brightleaf(), { figures: [yearly('sales', { '2026-03': 2600 })] });
  record(after, { add: [target()] });
  record(after, { results: [{ id: 'p1', happened: 'dropped', on: '2026-10', result: 'they gave the target up', source: ['later'] }] });
  assert.equal(stands(after)[0], 'missed');
  assert.match(stands(after)[1], /came to Rs 2,600 crore\. They gave it up in Oct 2026: they gave the target up\.$/);
  // It got there all the same.
  const got = putNumbers(brightleaf(), { figures: [yearly('sales', { '2026-03': 2750 })] });
  record(got, { add: [target({ outcome: { happened: 'dropped', on: '2025-10', result: 'they said it was out of reach', source: ['later'] } })] });
  assert.equal(stands(got)[0], 'kept');
  assert.match(stands(got)[1], /They gave it up in Oct 2025: they said it was out of reach\.$/);
});

test('a promise put off, and one given a date again, are both told as news', () => {
  const board = brightleaf();
  record(board, { add: [promise({ by: '2027-03', moved: [] })] });
  record(board, { moved: [{ id: 'p1', to: '2027-06', said: '2026-08-01', why: 'The machines came late.', source: ['later'] }] });
  const off = record(board, { results: [{ id: 'p1', happened: 'putoff', on: '2026-10', result: 'put off until the licence comes', source: ['later'] }] });
  assert.match(off.moves.map(promiseMoved).join(' '), /The promise "New packing plant running" was put off, with no new date\./);
  const back = record(board, { moved: [{ id: 'p1', to: '2027-09', said: '2026-11-12', why: 'The licence has come.', source: ['later'] }] });
  assert.match(back.moves.map(promiseMoved).join(' '), /has a date again\./);
  const again = record(board, { moved: [{ id: 'p1', to: '2027-12', said: '2026-11-20', why: 'Rain stopped the work.', source: ['later'] }] });
  assert.match(again.moves.map(promiseMoved).join(' '), /was pushed back again\./);
  assert.deepEqual(promiseMoves(board.promises, board.promises, board.figures, board.figures, TODAY), []);
});

test('a date that passed with no word is a question of its own, and is never counted among what slipped', () => {
  const board = brightleaf();
  record(board, { add: [promise({ label: 'Forty tea rooms open', what: 'Have forty tea rooms open in the country.' }), promise({ label: 'Iced tea in every state', what: 'Sell its iced tea in every single state.' })] });
  const map = drawn(promisesMap(board, TODAY), board);
  assert.equal(step(map, 'The ones that slipped'), '');
  assert.equal(step(map, 'No word found'), 'The dates of two promises passed, and nothing on this board says what happened. "Forty tea rooms open" (Dec 2025). "Iced tea in every state" (Dec 2025). That counts neither as kept nor as not kept. It is something to look for.');
  assert.equal(box(map, 'p1-now').kind, 'question');
  record(board, { add: [promise({ outcome: { happened: 'missed', on: '2026-01', result: 'only half of it was built', source: ['call24'] } })] });
  const both = drawn(promisesMap(board, TODAY), board);
  assert.equal(step(both, 'The ones that slipped'), '"New packing plant running" was not kept: only half of it was built.');
  assert.match(step(both, 'No word found'), /two promises/);
});

test('promises taken off the record have a box of their own, with their names and the reasons given', () => {
  const board = brightleaf();
  const missed = (result) => ({ outcome: { happened: 'missed', on: '2026-01', result, source: ['call24'] } });
  record(board, { add: [promise(missed('only half of it was built')), promise({ label: 'Forty tea rooms open', what: 'Have forty tea rooms open in the country.', ...missed('only twelve were open') }), promise({ label: 'Iced tea in every state', what: 'Sell its iced tea in every single state.', outcome: { happened: 'done', on: '2025-11', result: 'on sale in every state', source: ['call24'] } })] });
  record(board, { remove: [{ id: 'p1', why: 'It is no longer worth showing.' }, { id: 'p2', why: 'It is no longer worth showing either.' }] });
  const map = drawn(promisesMap(board, TODAY), board);
  const { detail, sub } = box(map, 'taken');
  assert.equal(sub, 'two promises: open this to see why');
  for (const said of [/"New packing plant running" stood as "not kept"/, /"It is no longer worth showing\."/, /"Forty tea rooms open" stood as "not kept"/, /"It is no longer worth showing either\."/]) assert.match(detail, said);
  lacks(wordsOf(map), /recorded by mistake/);
  assert.match(step(map, 'What it tells you'), /Two promises were taken off the record: open that box to see why\.$/);
  // However many there are, the box stays whole.
  const many = brightleaf();
  record(many, { add: Array.from({ length: 9 }, (_, i) => promise({ label: `Packing plant number ${i + 1} is running`, what: `Have packing plant number ${i + 1} working.`, ...missed('it was not built in the end') })) });
  record(many, { remove: Array.from({ length: 8 }, (_, i) => ({ id: `p${i + 1}`, why: `The people who run the company asked for plant ${i + 1} to be looked at again another time, so it was left out here.` })) });
  assert.match(box(drawn(promisesMap(many, TODAY), many), 'taken').detail, /(more was|more were) taken off as well\.$/);
});

test('one can be taken off and put right in the same go', () => {
  const board = brightleaf();
  record(board, { add: [promise()] });
  record(board, { remove: [{ id: 'p1', why: 'The wrong document was cited for it.' }], add: [promise({ source: ['later'] })] });
  assert.deepEqual(promiseRows(board, TODAY).map((r) => r.id), ['p2']);
  const forces = brightleaf();
  const force = { kind: 'tariffs', label: 'US tax on imported tea', now: 'The United States adds a tax of 20 in every 100 to tea packed abroad.', source: ['call24'], touches: [{ map: 'money', node: 'sales', effect: 'hurts', how: 'Its packs cost American shops more, so they order fewer.' }] };
  forces.forces = planForces({ add: [force] }, forces, { today: TODAY }).forces;
  assert.deepEqual(planForces({ remove: [{ id: 'f1', why: 'The wrong document was cited for it.' }], add: [{ ...force, source: ['ar25'] }] }, forces, { today: TODAY }).errors, []);
});

test('the date that came and went is named, a document dated by its year is not called older, and every promise just due is named', () => {
  const board = brightleaf();
  record(board, { add: [promise({ outcome: { happened: 'missed', on: '2026-01', result: 'only half of it was built', source: ['call24'] } })] });
  record(board, { moved: [{ id: 'p1', to: '2027-06', said: '2026-08-01', why: 'The second half is ordered.', source: ['later'] }] });
  record(board, { moved: [{ id: 'p1', to: '2027-09', said: '2026-11-12', source: ['later'] }] });
  assert.match(stands(board)[1], /Dec 2025 came and went first: only half of it was built\./);
  const dated = (date) => { const b = brightleaf(); b.promises = planPromises({ add: [promise()] }, b, { today: TODAY }).promises; return planPromises({ sources: [{ ...LATER_CALL, id: 'annual', date }], results: [{ id: 'p1', happened: 'done', on: '2026-03', result: 'the plant was shipping', source: ['annual'] }] }, b, { today: TODAY }).warnings.filter((w) => /before that/.test(w)); };
  assert.deepEqual(dated('2026'), []);
  assert.equal(dated('2025').length, 1);
  const due = brightleaf();
  record(due, { add: ['One', 'Two', 'Three'].map((n) => promise({ label: `${n} thing done by November`, what: `Have thing ${n} finished and in use.`, by: '2026-11' })) });
  for (const n of ['One', 'Two', 'Three']) assert.match(step(drawn(promisesMap(due, TODAY), due), 'What is still to come'), new RegExp(`"${n} thing done by November" \\(Nov 2026\\)`));
});

test('the record counts what it says it counts, over every way a promise can stand', () => {
  const kinds = [['done', '2025-11'], ['done', '2026-03'], ['missed', '2026-01'], ['dropped', '2025-10'], ['putoff', '2025-10'], null];
  const board = brightleaf();
  record(board, { add: Array.from({ length: 12 }, (_, i) => promise({ label: `Plant number ${i + 1} running`, what: `Have packing plant number ${i + 1} working.`, ...(kinds[i % 6] ? { outcome: { happened: kinds[i % 6][0], on: kinds[i % 6][1], result: 'as they told the call', source: ['call24'] } } : {}) })) });
  const t = tally(promiseRows(board, TODAY));
  assert.deepEqual([t.kept, t.late, t.missed, t.dropped, t.moved, t.silent, t.settled, t.come], [2, 2, 2, 2, 2, 2, 10, 12]);
  const map = drawn(promisesMap(board, TODAY), board);
  assert.equal(box(map, 'record').value, '2 of 10 kept on time');
  assert.match(step(map, 'The ones that slipped'), /^Eight have slipped\./);
});

test('a promise due the month it was made, or for a month its series no longer ends in, is judged without stopping the board', () => {
  const quarter = (points) => ({ id: 'income-q', name: 'Total income, each quarter', unit: 'Rs crore', every: 'quarter', points: points.map(([period, value]) => ({ period, value, source: ['ar25'] })) });
  const stood = (extra, points) => {
    const board = putNumbers(brightleaf(), { figures: [quarter(points)] });
    // Put on the record by hand: the tool refuses a month that does not fit, but a company can change when its year ends afterwards.
    board.promises = [{ id: 'p1', label: 'Income past Rs 900 crore', what: 'Take total income past Rs 900 crore.', who: '', quote: '', source: ['call24'], moved: [], outcome: null, off: false, log: [], test: { measure: 'income-q', atLeast: 900, when: 'by' }, ...extra }];
    return promiseRows(board, on('2027-09-01'))[0];
  };
  const moved = [{ to: '2027-03', said: '2026-10-01', why: '', source: ['call24'] }];
  const same = stood({ said: '2026-09-02', by: '2026-09', moved }, [['2026-12', 850], ['2027-03', 860]]);
  assert.equal(same.state, 'moved');
  assert.match(same.text, /The reported figure for Jul-Sep 2026 is not in the numbers table/);
  assert.equal(stood({ said: '2026-08-02', by: '2026-11', moved }, [['2026-09', 840], ['2026-12', 850], ['2027-03', 860]]).state, 'moved');
  assert.equal(stood({ said: '2026-09-02', by: '2026-09', moved: [] }, [['2026-09', 850]]).state, 'missed');
});

test('exactly one point between growth for ever and what an owner needs is enough, however the numbers are written', () => {
  for (const [ret, after] of [[8.2, 7.2], [8.7, 7.7], [12.3, 11.3], [9, 8]]) assert.deepEqual(priceNeeds(brightleaf().figures, { ...ASSUMED, return: ret, after }).errors, [], `${ret} and ${after}`);
  has(priceNeeds(brightleaf().figures, { ...ASSUMED, return: 8.2, after: 7.3 }).errors, /at least one point below/);
});

test('figures with many digits never push the end of a sentence off a map', () => {
  const large = (id, value) => ({ id, unit: 'INR crore', every: id === 'cash' ? 'point' : 'year', points: [{ period: id === 'cash' ? '2025-03-31' : '2025-03', value, source: ['ar25'] }] });
  const board = brightleaf();
  board.figures = [];
  putNumbers(board, { figures: [large('profit', -146300), large('cash-ops', -238700), large('capex', 556000), large('dividends', 194000), large('cash', 201100)] });
  const cash = drawn(cashMap(board, '2025-03'), board);
  board.debt = { unit: 'INR crore', asOf: '2025-03', source: ['ar25'], due: [{ by: '2026-09', amount: 251511, what: 'Bank loans' }] };
  const debt = drawn(debtMap(board), board);
  for (const map of [cash, debt]) for (const text of [map.summary, ...map.nodes.map((n) => n.detail), ...map.walkthrough.map((s) => s.text)]) { assert.match(text, /[.!?”"]$/, text); lacks(text, /…/); }
  assert.match(debt.summary, /due by Sep 2026: it needs new borrowing\.$/);
});

test('bank lines are not said to stand beside cash the map does not know of', () => {
  const board = owing([{ by: '2026-03', amount: 500, what: 'Bank loan' }], [], { lines: 400 });
  assert.match(box(drawn(debtMap(board), board), 'due-2026-03').detail, /The cash on hand does not cover it, so it needs the bank lines too\. How much cash the business produces is not in the numbers table\.$/);
});

test('an old growth record is not called the latest year, and the map says why nothing newer is compared', () => {
  const did = (points) => { const b = brightleaf({ ...NUMBERS, figures: NUMBERS.figures.map((f) => (f.id === 'sales' ? yearly('sales', points) : f)) }); return box(drawn(priceMap(set(b)), b), 'did'); };
  const old = did({ '2021-03': 1000, '2022-03': 1100, '2024-09': 1300 });
  assert.equal(old.value, '10% in the year');
  assert.match(old.sub, /^to Mar 2022/);
  assert.match(old.detail, /The newest reading, for the twelve months to Sep 2024, has no reading a year before it to compare with\./);
  assert.equal(did({ '2023-03': 1000, '2024-03': 1100 }).value, '10% in the latest year');
  // The newest year grew from a loss. That is not "no year before it": there is one, and growth from it means nothing.
  const bank2 = bank([yearly('profit', { '2021-03': 100, '2022-03': 110, '2023-03': -40, '2024-03': 90 }), point('book', '2024-03-31', 900), point('market-value', '2025-07-01', 1500)], { earns: 10 });
  assert.match(box(drawn(priceMap(bank2), bank2), 'did').detail, /is not set against the year before it, because growth from or to a loss has no meaning\.|over the 3 years/);
});

// ---- Outside forces, and the words of both records --------------------------------------------

test('words that advise or pass a verdict are refused wherever the board repeats them, and plain facts are not', () => {
  const force = (now) => planForces({ add: [{ kind: 'other', label: 'Something outside', now, source: ['call24'], touches: [{ map: 'money', node: 'sales', effect: 'hurts', how: 'Its packs cost more, so shops order fewer.' }] }] }, brightleaf(), { today: TODAY }).errors;
  const result = (text) => { const b = brightleaf(); b.promises = planPromises({ add: [promise()] }, b, { today: TODAY }).promises; return planPromises({ results: [{ id: 'p1', happened: 'missed', on: '2026-01', result: text, source: ['call24'] }] }, b, { today: TODAY }).errors; };
  for (const x of ['The government pays growers the gap when leaf sells below its target price.', 'The fair value of its investments fell in the quarter.', 'Shareholders should receive the money by June.', 'The tax adds Rs 5 a share to what it pays out.']) assert.deepEqual(force(x), [], x);
  for (const x of ['Fair value is about Rs 900 a share after the tax cut.', 'Shareholders should sell before the tax bites.', 'Brokers cut the target price after the tax rise.', 'The shares are worth Rs 900 after the cut.']) has(force(x), /says what to do or what a share is worth/);
  for (const x of ['hold more stock than a year ago', 'the Honest Company line went on sale', 'fined by the regulator for misleading investors', 'the plant was lying idle']) assert.deepEqual(result(x), [], x);
  for (const x of ['they misled shareholders about it', 'they lied about the plant', 'management was not honest about it', 'ordered them late and lied about it']) has(result(x), /passes judgement on people/);
  // The reason for a new date, the reason for taking one off, the promise itself and its name.
  const plan = (input, b = brightleaf()) => planPromises(input, b, { today: TODAY }).errors;
  has(plan({ add: [promise({ moved: [{ to: '2027-06', said: '2025-11-20', why: 'They lied about the machines.', source: ['call24'] }] })] }), /moved\[0\]: "why" passes judgement/);
  has(plan({ add: [promise({ label: 'Liars on the board' })] }), /"label" passes judgement/);
  has(plan({ add: [promise({ what: 'Buy the shares before the plant opens.' })] }), /"what" says what to do/);
  const board = brightleaf();
  record(board, { add: [promise(), promise({ label: 'Forty tea rooms open', what: 'Have forty tea rooms open in the country.' })] });
  has(plan({ remove: [{ id: 'p1', why: 'They are crooks, so why keep it.' }] }, board), /"why" passes judgement/);
});

test('how old an outside force is goes by the calendar here, and by its own document', () => {
  const board = brightleaf();
  const added = planForces({ sources: [{ id: 'order', title: 'The order (sample)', url: 'https://example.com/order', type: 'official', date: '2024-05-20' }], add: [{ kind: 'tariffs', label: 'US tax on imported tea', now: 'The United States adds a tax of 20 in every 100 to tea packed abroad.', source: ['call24'], touches: [{ map: 'money', node: 'sales', effect: 'hurts', how: 'Its packs cost American shops more, so they order fewer.' }] }] }, board, { today: TODAY });
  assert.deepEqual(added.errors, []);
  board.forces = added.forces;
  drawn(forcesMap(board, TODAY), board);
  const [f] = board.forces;
  f.source = [];
  f.basis = 'unverified';
  f.lookedAt = new Date(2026, 5, 1, 0, 30).toISOString(); // half past midnight on 1 June, wherever this computer is
  assert.match(forceRows(board, new Date(2027, 0, 2, 12))[0].oldWhy, /was noted in Jun 2026/);
});
