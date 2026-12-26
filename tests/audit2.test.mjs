// One test for each fault the second audit found (December 2026), so none of them can come back quietly.
// The first audit's tests are in audit.test.mjs. Run with: npm test
// Everything here is about Brightleaf Tea, the made-up company. None of the figures is real.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { BUILD } from '../skills/whiteboard/scripts/lib/build.mjs';
import { runChecks } from '../skills/whiteboard/scripts/lib/change.mjs';
import { cashMap, debtMap, dueIds, forcesMap, plainAssume, priceMap, promisesMap, valueMap } from '../skills/whiteboard/scripts/lib/draw.mjs';
import { forceMoved, forceRows, planForces } from '../skills/whiteboard/scripts/lib/forces.mjs';
import { TOOL_MAPS, isId, localDay, putMap, putSources } from '../skills/whiteboard/scripts/lib/model.mjs';
import { planPromises, promiseRows, removedPromises, tally } from '../skills/whiteboard/scripts/lib/promises.mjs';
import { apart, auditNumbers, cashBridge, checkNumbers, debtCover, exact, isRolling, mergeNumbers, pc, priceNeeds, series, spanOf, testLine, valueCases, yearEnds } from '../skills/whiteboard/scripts/lib/sums.mjs';
import { leadsInside } from '../skills/whiteboard/scripts/lib/watch.mjs';
import { ASSUMED, NUMBERS, brightleaf, copy, example, point, putNumbers, sample, sandbox, toolCheck, wordsOf, yearly } from './brightleaf.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TODAY = new Date('2026-12-22T12:00:00');
const CASES = { careful: { growth: 5, margin: 13 }, middle: { growth: 9 }, hopeful: { growth: 13, margin: 17 } };
const has = (list, expected) => assert.ok(list.some((x) => expected.test(x)), `expected ${expected}, got: ${list.join(' / ') || 'nothing'}`);
const lacks = (text, unwanted) => assert.ok(!unwanted.test(text), `should not say ${unwanted}: ${text.match(unwanted)?.[0]}`);
const box = (map, id) => map.nodes.find((n) => n.id === id);
const link = (map, from, to) => map.edges.find((e) => e.from === from && e.to === to);
const step = (map, title) => map.walkthrough.find((s) => s.title === title)?.text || '';

/** Assumptions and cases set the way the server stores them. */
function set(board, assume = ASSUMED, cases = null) {
  board.assume = Object.fromEntries(Object.entries(assume).map(([k, value]) => [k, k === 'method' ? value : { value, by: 'assistant', why: 'Set for this test.' }]));
  if (cases) board.cases = Object.fromEntries(Object.entries(cases).map(([k, s]) => [k, { set: s, by: 'assistant', why: 'What would have to happen, for this test.', said: '' }]));
  return board;
}
/** Brightleaf with more readings put in the way the tool puts them in. */
const withNumbers = (figures, board = brightleaf()) => putNumbers(board, { figures });
/** A map that is drawn and passes the same checks as any other, or the test stops here. */
function drawn(built, board) {
  assert.deepEqual(built.errors, []);
  assert.deepEqual(toolCheck(board, built.map).errors, []);
  lacks(wordsOf(built.map), /undefined|NaN|\[object|\d\.\d{5,}|-0\b(?!\.)/);
  return built.map;
}

// ---- A bank is followed through its own balance sheet ------------------------------------------

const L = { method: 'lender', return: 13, years: 10, after: 5 };
const lender = (profit, book, cost, before = profit * 0.9) => [yearly('profit', { '2024-03': before, '2025-03': profit }), point('book', '2025-03-31', book), point('market-value', '2025-07-01', cost)];
function lent(figures, assume) {
  const board = brightleaf();
  board.figures = [];
  putNumbers(board, { figures });
  return set(board, assume);
}
/** The same sum the long way: profit grows, the funds rise in step, and each year pays out the profit less that rise. Rates as fractions. */
function byHand({ start, earns, ret, years, after, g }) {
  let e = start;
  let total = 0;
  for (let y = 1; y <= years; y++) { const next = e * (1 + g); total += (next - (next - e) / earns) / (1 + ret) ** y; e = next; }
  const next = e * (1 + after);
  return total + (next - (next - e) / earns) / (ret - after) / (1 + ret) ** years;
}

test('a lender that earns enough is worth more the faster it grows, at every rate, and one that earns too little is worth less', () => {
  // The rule the whole method turns on, checked against the sum done the long way: never "rises, then falls".
  for (const [earns, ret] of [[16, 13], [14, 12], [10, 13], [8, 10], [11.6, 13], [11.4, 13]]) {
    const at = (g) => byHand({ start: 1000, earns: earns / 100, ret: ret / 100, years: 10, after: 0.05, g });
    const values = [-0.1, -0.02, 0, 0.04, 0.1, 0.2, 0.35].map(at);
    const rising = values.every((v, i) => i === 0 || v > values[i - 1]);
    const falling = values.every((v, i) => i === 0 || v < values[i - 1]);
    assert.ok(rising || falling, `at ${earns} earned and ${ret} needed the sum turns round: ${values.map(Math.round)}`);
    assert.equal(rising, (earns / 100) * (1 + ret / 100) > ret / 100);
    const r = priceNeeds(lent(lender(1000, 10000, 9000), { ...L, return: ret, earns }).figures, { ...L, return: ret, earns });
    assert.equal(r.drag === null, rising, 'the map only says growing does not help when it does not');
  }
});

test('the growth a lender needs is one rate, and the sum done the long way gives the price back', () => {
  const board = lent(lender(1600, 10000, 20000), { ...L, earns: 16 });
  const r = priceNeeds(board.figures, plainAssume(board.assume));
  assert.deepEqual(r.errors, []);
  assert.equal(typeof r.needs.growth.value, 'number');
  const back = byHand({ start: 1600, earns: 0.16, ret: 0.13, years: 10, after: 0.05, g: r.needs.growth.value / 100 });
  assert.ok(Math.abs(back / 20000 - 1) < 0.01, `the rate found gives ${Math.round(back)}, not the 20,000 it is priced at`);
  assert.equal(r.start.profit, r.start.reported, 'at the rate it earns today the sums start from the profit it reported');
  drawn(priceMap(board), board);
});

test('when the earning rate assumed is not today\'s, the map says what profit the growth is counted from', () => {
  const board = lent(lender(1000, 10000, 20000), { ...L, earns: 14 });
  const built = priceMap(board);
  const map = drawn(built, board);
  assert.deepEqual(built.result.start, { profit: 1400, reported: 1000, funds: 10000, fundsDate: '2025-03-31' });
  assert.match(box(map, 'grow').detail, /That is counted from Rs 1,400 crore a year: what its funds would make at the 14 on each 100 assumed\. It reported Rs 1,000 crore, which is 10 on each 100\./);
  assert.match(map.summary, /The sums start from Rs 1,400 crore of profit a year, not the Rs 1,000 crore it reported\. This is what the price requires, not a forecast\.$/);
  // Growth from a profit it has not made is not set beside the growth it has managed as if the two were alike.
  assert.equal(link(map, 'did', 'grow').label, 'for comparison');
  const back = byHand({ start: 1400, earns: 0.14, ret: 0.13, years: 10, after: 0.05, g: built.result.needs.growth.value / 100 });
  assert.ok(Math.abs(back / 20000 - 1) < 0.01);
  // The three cases start from the same place, and say so.
  set(board, { ...L, earns: 14 }, { careful: { growth: 6 }, middle: { growth: 10 }, hopeful: { growth: 14 } });
  const value = valueMap(board);
  assert.deepEqual(value.errors, []);
  assert.match(wordsOf(value.map), /Rs 1,400 crore/);
});

test('a lender\'s funds must be dated with its profit, or what it earns on them means nothing', () => {
  const stale = lent([yearly('profit', { '2024-03': 900, '2025-03': 1000 }), point('book', '2024-03-31', 9000), point('market-value', '2025-07-01', 20000)], { ...L, earns: 12 });
  has(priceNeeds(stale.figures, plainAssume(stale.assume)).errors, /"book" \(shareholders' funds\) is dated 31 Mar 2024, but "profit" is for the year to Mar 2025\. Give the funds as they stood at the end of that period/);
  const near = lent([yearly('profit', { '2024-03': 900, '2025-03': 1000 }), point('book', '2025-04-30', 9000), point('market-value', '2025-07-01', 20000)], { ...L, earns: 12 });
  assert.deepEqual(priceNeeds(near.figures, plainAssume(near.assume)).errors, [], 'a balance sheet a few weeks either side is the same one');
});

// ---- The latest twelve months are not a financial year ----------------------------------------

test('a twelve-month reading is known by its month and is never counted as one more year', () => {
  const sales = series(withNumbers([yearly('sales', { '2024-03': 2250, '2025-03': 2280, '2025-09': 2500 })]).figures, 'sales');
  assert.equal(yearEnds(sales).month, '03');
  assert.deepEqual([isRolling(sales, '2025-09'), isRolling(sales, '2025-03'), spanOf(sales, '2025-09'), spanOf(sales, '2025-03')], [true, false, 'twelve', 'year']);
  const day = new Date('2025-12-01T12:00:00');
  // Two financial years below the line: crossed, and twelve months that overlap the last of them do not undo it.
  const crossed = testLine({ when: 'below', level: 2300, runs: 2 }, sales, day);
  assert.deepEqual([crossed.state, crossed.run, crossed.latest.period], ['crossed', 2, '2025-03']);
  assert.match(crossed.text, /In the twelve months to Sep 2025 it was Rs 2,500 crore, back on the other side\. That overlaps the last financial year, so it is not counted as one more year\.$/);
  // One financial year below it and twelve months below it are not two years in a row.
  const once = series(withNumbers([yearly('sales', { '2024-03': 2400, '2025-03': 2280, '2025-09': 2200 })]).figures, 'sales');
  const close = testLine({ when: 'below', level: 2300, runs: 2 }, once, day);
  assert.notEqual(close.state, 'crossed');
  assert.equal(close.run, 1);
  assert.match(close.text, /In the twelve months to Sep 2025 it was Rs 2,200 crore, on the wrong side of the line\. That overlaps the last financial year/);
  // A line that needs one reading may use the newest there is, and names it for what it is.
  const one = testLine({ when: 'above', level: 2450, runs: 1 }, sales, day);
  assert.deepEqual([one.state, one.latest.period], ['crossed', '2025-09']);
  assert.match(one.text, /^Sales was Rs 2,500 crore in the twelve months to Sep 2025: above Rs 2,450 crore has happened\./);
  // The reminder that a newer year should be out goes by the financial years, so a twelve-month reading does not silence it.
  assert.equal(testLine({ when: 'below', level: 2300, runs: 2 }, sales, new Date('2026-12-01T12:00:00')).due, true);
  assert.equal(testLine({ when: 'below', level: 2300, runs: 2 }, sales, day).due, false);
});

test('the price map may start from the latest twelve months, and says which period each figure is for', () => {
  const all = set(withNumbers([yearly('sales', { '2025-09': 2500 }), yearly('op-profit', { '2025-09': 410 }), yearly('profit', { '2025-09': 300 })]));
  const map = drawn(priceMap(all), all);
  assert.match(box(map, 'keeps').detail, /on each 100 of sales in the twelve months to Sep 2025\. The sums assume 16\./);
  assert.equal(box(map, 'keeps').value, '16.4 of every 100');
  // The record of growth still comes from the financial years, and says why the newest reading is not in it.
  assert.match(box(map, 'did').detail, /Sales grew 10\.1% in the year to Mar 2025\..*The newest reading, for the twelve months to Sep 2025, has no reading a year before it to compare with\./);
  // Sales for the twelve months, but profit from running the business only for the full year: both figures come from one period, and the box says so.
  const part = set(withNumbers([yearly('sales', { '2025-09': 2500 })]));
  const keeps = box(drawn(priceMap(part), part), 'keeps');
  assert.equal(keeps.value, '16 of every 100', '384 on 2,400, not 384 on 2,500');
  assert.match(keeps.detail, /in the year to Mar 2025\. It is not in the numbers table for the twelve months to Sep 2025, which is where the sums start\./);
});

test('a promise for a year end is not settled by the twelve months to another month', () => {
  const board = withNumbers([yearly('sales', { '2025-09': 2750 })]);
  const p = planPromises({ add: [{ label: 'Sales past Rs 2,700 crore', what: 'Take yearly sales past Rs 2,700 crore.', said: '2024-05-20', by: '2026-03', source: ['call24'], test: { measure: 'sales', atLeast: 2700, when: 'by' } }] }, board, { today: new Date('2025-12-01T12:00:00') });
  assert.deepEqual(p.errors, []);
  board.promises = p.promises;
  assert.equal(promiseRows(board, new Date('2025-12-01T12:00:00'))[0].state, 'waiting', 'twelve months that overlap last year are not the year that was promised');
  // A new date must still be a month the series is reported for as a financial year.
  has(planPromises({ moved: [{ id: 'p1', to: '2026-09', said: '2025-11-12', why: 'Leaf prices rose.', source: ['call24'] }] }, board, { today: new Date('2025-12-01T12:00:00') }).errors, /2026-09/);
});

// ---- An estimate is marked as one, wherever it leads ---------------------------------------------

test('a year worked out by the assistant draws, and everything that rests on it is marked as an estimate', () => {
  const est = (id, value) => ({ id, points: [{ period: '2026-03', value, basis: 'estimate', note: 'The four quarters added up.' }] });
  const board = set(withNumbers([est('sales', 2650), est('op-profit', 420), est('profit', 310)]), ASSUMED, CASES);
  const map = drawn(priceMap(board), board);
  assert.equal(box(map, 'did').basis, 'estimate');
  assert.match(box(map, 'did').detail, /This is worked out from the numbers table, and one of the figures it rests on is an estimate\./);
  assert.deepEqual([box(map, 'grow').basis, box(map, 'keeps').basis, box(map, 'range').basis], ['estimate', 'estimate', 'estimate']);
  const value = drawn(valueMap(board), board);
  assert.deepEqual(['careful-worth', 'middle-worth', 'hopeful-worth', 'room'].map((id) => box(value, id).basis), ['estimate', 'estimate', 'estimate', 'estimate']);
  // Nothing estimated: nothing marked.
  const plain = set(brightleaf(), ASSUMED, CASES);
  assert.deepEqual([box(priceMap(plain).map, 'grow').basis, box(valueMap(plain).map, 'middle-worth').basis], ['worked', 'worked']);
});

// ---- Profit to cash ---------------------------------------------------------------------------

const cashed = (extra) => withNumbers([yearly('cash-ops', { '2025-03': 300 }), yearly('capex', { '2025-03': 120 }), point('cash', '2024-03-31', 250), ...extra]);

test('what is left is called savings only when the cash on hand moved by the same amount', () => {
  // 300 in, 120 spent, 130 paid out: 50 left, and the cash on hand rose from 250 to 300.
  const agrees = cashed([yearly('dividends', { '2025-03': 130 })]);
  const kept = box(drawn(cashMap(agrees, '2025-03'), agrees), 'kept');
  assert.equal(kept.label, 'Added to its savings');
  assert.match(kept.detail, /The cash on hand rose by Rs 50 crore over the year, which agrees\.$/);
  // Only 60 paid out: 120 left on the map, but the cash on hand still rose by only 50. The map does not call the 120 savings.
  const apartBoard = cashed([yearly('dividends', { '2025-03': 60 })]);
  const left = box(drawn(cashMap(apartBoard, '2025-03'), apartBoard), 'kept');
  assert.deepEqual([left.label, left.value, left.sub], ['Left after what is shown', 'Rs 120 crore', 'the cash on hand rose by Rs 50 crore']);
  assert.match(left.detail, /Not all of it went into its savings: the cash on hand rose by Rs 50 crore over the year\. The difference of Rs 70 crore went on things this map does not show, such as share buy-backs, loan repayments, interest paid and others/);
  // "Agrees" means the two figures, not a rounding accident: a crore apart is the same, seventy apart is not.
  assert.equal(cashBridge(cashed([yearly('dividends', { '2025-03': 129 })]).figures, '2025-03').agrees, true);
  assert.deepEqual([cashBridge(apartBoard.figures, '2025-03').agrees, cashBridge(apartBoard.figures, '2025-03').unexplained], [false, -70]);
});

test('money raised is only said to pay for something when it was needed, and interest paid has a box of its own', () => {
  // The business paid for everything itself, so the new loan did not "help pay" for the dividend.
  const spare = cashed([yearly('dividends', { '2025-03': 130 }), yearly('debt-raised', { '2025-03': 200 })]);
  assert.equal(link(drawn(cashMap(spare, '2025-03'), spare), 'debt-raised', 'kept').label, 'went into its cash');
  // Here the payouts come to more than the cash left over, and the loan fills the gap.
  const needed = cashed([yearly('dividends', { '2025-03': 260 }), yearly('debt-raised', { '2025-03': 130 })]);
  const map = drawn(cashMap(needed, '2025-03'), needed);
  assert.ok(map.edges.some((e) => e.from === 'debt-raised' && /helped pay for|filled the gap/.test(e.label || '')), map.edges.map((e) => `${e.from}>${e.to}: ${e.label}`).join(' / '));
  // Indian accounts show interest paid apart from cash from running the business. With it the sums close.
  const interest = cashed([yearly('dividends', { '2025-03': 100 }), yearly('interest-paid', { '2025-03': 30 })]);
  const paid = drawn(cashMap(interest, '2025-03'), interest);
  assert.deepEqual([box(paid, 'interest-paid').label, box(paid, 'interest-paid').value, box(paid, 'kept').label], ['Paid as interest', 'Rs 30 crore', 'Added to its savings']);
  has(checkNumbers({ figures: [yearly('interest-paid', { '2025-03': -30 })] }, brightleaf(), TODAY).errors, /leave the sign off/);
});

test('when the cash left over was not enough, what remains at the end is drawn as coming from the money raised', () => {
  // A year that used up 80 and spent 40: 120 short. New shares brought in 200, so 80 went into its cash. None of that came out of the shortfall.
  const burning = brightleaf();
  putNumbers(burning, { figures: [yearly('profit', { '2025-03': -50 }), yearly('cash-ops', { '2025-03': -80 }), yearly('capex', { '2025-03': 40 }), yearly('shares-issued', { '2025-03': 200 }), point('cash', '2024-03-31', 220)] });
  const map = drawn(cashMap(burning, '2025-03'), burning);
  assert.equal(box(map, 'kept').label, 'Added to its savings');
  assert.deepEqual(map.edges.filter((e) => e.to === 'kept').map((e) => [e.from, e.label]), [['shares-issued', 'the rest went into its cash']]);
  assert.equal(link(map, 'shares-issued', 'left').label, 'filled the gap');
  // With enough left over, what remains still comes from there.
  const plenty = cashed([yearly('dividends', { '2025-03': 130 })]);
  assert.deepEqual(drawn(cashMap(plenty, '2025-03'), plenty).edges.filter((e) => e.to === 'kept').map((e) => e.from), ['left']);
});

test('with two cash readings in one month, the year starts from the newer one', () => {
  const board = cashed([yearly('dividends', { '2025-03': 130 })]);
  putNumbers(board, { figures: [{ id: 'cash', points: [{ period: '2024-03-15', value: 999, source: ['ar25'] }] }] });
  assert.equal(cashBridge(board.figures, '2025-03').moved, 50, 'from the 250 on 31 March, not the 999 on the 15th');
});

// ---- Debt ---------------------------------------------------------------------------------------

const owing = (debt, extra = []) => { const b = withNumbers([yearly('cash-ops', { '2025-03': 300 }), yearly('capex', { '2025-03': 120 }), ...extra]); b.debt = { unit: 'Rs crore', asOf: '2025-03', source: ['ar25'], ...debt }; return b; };

test('debts with no date to repay by are named beside the loans, and two loans due in one month are told apart', () => {
  const board = owing({ due: [{ by: '2026-03', amount: 60, what: 'Bank loan' }, { by: '2026-03', amount: 50, what: 'Bonds sold to the public' }], other: { amount: 40, what: 'Lease debts' } });
  const map = drawn(debtMap(board), board);
  assert.deepEqual(map.nodes.filter((n) => n.id.startsWith('due-')).map((n) => n.id), ['due-2026-03-bank-loan', 'due-2026-03-bonds-sold-to-the-public']);
  assert.deepEqual(dueIds([{ by: '2026-03', what: 'Bank loan' }, { by: '2026-03', what: 'Bonds sold to the public' }, { by: '2027-03', what: '' }]), ['due-2026-03-bank-loan', 'due-2026-03-bonds-sold-to-the-public', 'due-2027-03'], 'a month with one loan keeps its plain name');
  assert.match(box(map, 'owed').sub, /plus Rs 40 crore lease debts/);
  assert.match(box(map, 'owed').detail, /Beside these it owes Rs 40 crore of lease debts, which has no single date to repay by and is not set against its cash here\./);
  // 60 + 50 + 40 is the 150 in the numbers table, so the checks have nothing to say. Without the leases they would.
  putMap(board, map, { tool: 'debt' });
  const conflicts = (b) => runChecks(b, TODAY).issues.filter((i) => i.level === 'conflict').map((i) => i.text);
  assert.deepEqual(conflicts(board).filter((t) => /Debt map/.test(t)), []);
  const short = owing({ due: [{ by: '2026-03', amount: 60, what: 'Bank loan' }, { by: '2026-03', amount: 50, what: 'Bonds sold to the public' }] });
  putMap(short, drawn(debtMap(short), short), { tool: 'debt' });
  has(conflicts(short), /The Debt map lists Rs 110 crore/);
  has(debtCover({ ...board.debt, other: { amount: -5, what: 'Lease debts' } }, board.figures).errors, /other/);
});

test('the cash set against the loans is the cash at the balance sheet date, and interest paid comes off what the business produces', () => {
  const old = brightleaf();
  old.figures = old.figures.filter((f) => f.id !== 'cash');
  putNumbers(old, { figures: [point('cash', '2024-03-31', 250), yearly('cash-ops', { '2025-03': 300 }), yearly('capex', { '2025-03': 120 })] });
  has(debtCover({ unit: 'Rs crore', asOf: '2025-03', source: ['ar25'], due: [{ by: '2026-03', amount: 60 }] }, old.figures).errors, /needs "cash" \(cash and investments on hand\) at the balance sheet date, Mar 2025\. The newest reading before it is from 31 Mar 2024/);
  const paid = owing({ due: [{ by: '2026-03', amount: 60 }] }, [yearly('interest-paid', { '2025-03': 30 })]);
  const r = debtCover(paid.debt, paid.figures);
  assert.deepEqual([r.yearly, r.interest], [150, 30]);
});

test('cash that a business would have used up before a loan falls due is not shown standing in reserve', () => {
  const board = brightleaf();
  putNumbers(board, { figures: [yearly('cash-ops', { '2025-03': -100 }), yearly('capex', { '2025-03': 50 })] });
  board.debt = { unit: 'Rs crore', asOf: '2025-03', source: ['ar25'], lines: 100, due: [{ by: '2028-03', amount: 100, what: 'Bank loan' }] };
  const map = drawn(debtMap(board), board);
  assert.match(map.summary, /which the business is using up at Rs 150 crore a year/);
  assert.equal(link(map, 'business', 'cash').label, 'uses it up');
  assert.ok(!map.edges.some((e) => e.from === 'cash' && e.label === 'in reserve'), 'it will be gone by then');
});

// ---- The numbers table ----------------------------------------------------------------------------

test('the table refuses a second money unit and a period that has not ended, and a reading put in by mistake can be taken out', () => {
  const board = brightleaf();
  has(checkNumbers({ figures: [{ id: 'dividends', unit: '$ million', every: 'year', points: [{ period: '2025-03', value: 5, source: ['ar25'] }] }] }, board, TODAY).errors, /"dividends": this is in "\$ million", but the accounts on this board are in "Rs crore" \(as "sales" is\)\. Convert it/);
  has(checkNumbers({ figures: [yearly('sales', { '2027-03': 3000 })] }, board, TODAY).errors, /2027-03 has not ended yet\. A reading is for a period that is over: a forecast is not a reading\./);
  assert.deepEqual(checkNumbers({ figures: [yearly('sales', { '2026-03': 2650 })] }, board, TODAY).errors, []);
  // Taking a reading out needs a reason, must name one that is there, and keeps what was taken.
  has(checkNumbers({ drop: [{ id: 'sales', period: '2019-03', why: 'Typed in the wrong year by mistake.' }] }, board, TODAY).errors, /"sales" has no reading for 2019-03/);
  has(checkNumbers({ drop: [{ id: 'sales', period: '2022-03' }] }, board, TODAY).errors, /why/);
  const input = { drop: [{ id: 'sales', period: '2022-03', why: 'Typed in the wrong year by mistake.' }] };
  assert.deepEqual(checkNumbers(input, board, TODAY).errors, []);
  const merged = mergeNumbers(board.figures, input);
  assert.deepEqual(series(merged.figures, 'sales').points.map((p) => p.period), ['2023-03', '2024-03', '2025-03']);
  assert.deepEqual(merged.dropped.map((d) => [d.id, d.period, d.value, d.why]), [['sales', '2022-03', 1800, 'Typed in the wrong year by mistake.']]);
  // A whole series that a line is tested on cannot be taken out from under it.
  board.lines = [{ id: 'l1', measure: 'sales', when: 'below', level: 2000, runs: 1, by: 'assistant' }];
  has(checkNumbers({ drop: [{ id: 'sales', why: 'The whole series was put in by mistake.' }] }, board, TODAY).errors, /"sales" is what the line l1 is tested on, so the whole series cannot be taken out\. Take out the wrong readings one at a time/);
});

test('readings already in a saved table that the rules now refuse are flagged, and so is a map the tool can no longer draw', () => {
  const figures = [{ id: 'sales', unit: 'Rs crore', every: 'year', points: [{ period: '2031-03', value: 1, source: ['ar25'] }] }, { id: 'profit', unit: '$ million', every: 'year', points: [{ period: '2025-03', value: 1, source: ['ar25'] }] }];
  const found = auditNumbers(figures, TODAY);
  has(found, /"profit" is in "\$ million" but "sales" is in "Rs crore"/);
  has(found, /"sales" has a reading for 2031-03, which has not ended yet/);
  // A board saved with a price map whose assumptions have since gone: the checks say it cannot be worked out, and do not stay silent.
  const board = set(brightleaf());
  putMap(board, drawn(priceMap(board), board), { tool: 'price' });
  assert.deepEqual(runChecks(board, TODAY).issues.filter((i) => i.level === 'conflict'), []);
  board.assume = {};
  has(runChecks(board, TODAY).issues.map((i) => i.text), /The "What the price needs" map cannot be worked out from what is recorded now, so it still shows what it showed before: /);
  // A map written by hand under a name the tool now keeps for itself.
  const hand = brightleaf();
  putMap(hand, { ...copy(hand.maps.find((m) => m.id === 'money')), id: 'debt', title: 'Debt (written by hand)' });
  has(runChecks(hand, TODAY).issues.map((i) => i.text), /a map of its own called "debt"/);
});

test('a figure saved with the wrong sign is flagged and is not used in any sum', () => {
  // Boards saved before the sign was checked can hold spending as -120. Used as it is, "300 less -120" would leave 420.
  const board = cashed([yearly('dividends', { '2025-03': 60 })]);
  const put = (id, value) => { series(board.figures, id).points.at(-1).value = value; };
  put('capex', -120);
  const built = cashMap(board, '2025-03');
  const map = drawn(built, board);
  assert.deepEqual(built.wrong, ['capex']);
  assert.deepEqual([box(map, 'capex').kind, box(map, 'capex').sub, box(map, 'capex').value], ['question', 'the figure needs putting right', '']);
  assert.equal(box(map, 'left'), undefined, 'nothing is worked out from it');
  lacks(wordsOf(map), /minus Rs|Rs 420|-120/);
  has(runChecks(board, TODAY).issues.map((i) => i.text), /"capex" is money that went out, so it goes in as a plain amount, not as -120\./);
  // The same figure in the Debt map: what the business can spare is said to leave it out.
  const r = debtCover({ unit: 'Rs crore', asOf: '2025-03', source: ['ar25'], due: [{ by: '2026-03', amount: 60 }] }, board.figures);
  assert.deepEqual([r.yearly, r.capexMissing], [300, true]);
  // Loans below zero would lower the price of the business: the price sums stop and say which figure to fix.
  const owes = set(brightleaf());
  series(owes.figures, 'debt').points[0].value = -150;
  has(priceNeeds(owes.figures, plainAssume(owes.assume)).errors, /"debt" cannot be below zero\. Got -150\. If it owes nothing, give 0\. Put the right figure in with: numbers -/);
});

test('figures keep their separators, small prices keep their digits, and nothing is shown as minus nothing', () => {
  assert.deepEqual([pc(1234.5), pc(12.34), pc(-0.04)], ['1,235%', '12.3%', '0%']);
  assert.equal(exact(0.004567), '0.004567', 'a price of less than a paisa is not rounded to nothing');
  assert.deepEqual(apart(0.00412, 0.00419, 'Rs'), ['Rs 0.0041', 'Rs 0.0042'], 'two figures that differ are shown with enough digits to differ');
  assert.deepEqual(apart(2650, 2700, 'Rs crore'), ['Rs 2,650 crore', 'Rs 2,700 crore']);
});

test('names that every object answers to cannot be used as ids, and the lookup tables answer to none', () => {
  assert.deepEqual(['constructor', 'toString', '__proto__', 'hasOwnProperty', 'sales'].map((x) => isId(x)), [false, false, false, false, true]);
  assert.equal(Object.getPrototypeOf(TOOL_MAPS), null);
  assert.equal('constructor' in TOOL_MAPS, false);
  has(checkNumbers({ figures: [{ id: 'constructor', name: 'Something', unit: '%', every: 'year', points: [{ period: '2025-03', value: 1, source: ['ar25'] }] }] }, brightleaf(), TODAY).errors, /constructor/);
  // The day is the day where the investor is, not in London.
  assert.equal(localDay(new Date(2026, 11, 24, 23, 30)), '2026-12-24');
  assert.equal(localDay(new Date(2026, 0, 1, 0, 30)), '2026-01-01');
});

// ---- What the price needs: wording ------------------------------------------------------------------

test('the record of growth says which way each stretch went, in words', () => {
  const fell = set(brightleaf({ ...NUMBERS, figures: NUMBERS.figures.map((f) => (f.id === 'sales' ? yearly('sales', { '2022-03': 1800, '2023-03': 2100, '2024-03': 2500, '2025-03': 2400 }) : f)) }));
  const map = drawn(priceMap(fell), fell);
  assert.match(box(map, 'did').detail, /^Sales fell 4% in the year to Mar 2025\. Up to then they grew 10\.1% a year over the 3 years\./);
  assert.equal(box(map, 'did').value, 'fell 4% in the latest year');
  lacks(wordsOf(map), /grew -|-4%|fell -/);
});

test('three years in the table are enough to show what came before the latest one', () => {
  // Sales fell by a fifth, then grew a little. "Grew 4% in the latest year" alone would hide the fall.
  const board = set(brightleaf({ ...NUMBERS, figures: NUMBERS.figures.map((f) => (f.id === 'sales' ? yearly('sales', { '2023-03': 2900, '2024-03': 2310, '2025-03': 2400 }) : f)) }), ASSUMED, { careful: { growth: 2, margin: 13 }, middle: { growth: 6 }, hopeful: { growth: 10, margin: 17 } });
  const did = box(drawn(priceMap(board), board), 'did');
  assert.deepEqual([did.value, did.sub], ['3.9% in the latest year', 'to Mar 2025; fell 9% a year over 2 years']);
  assert.match(did.detail, /^Sales grew 3\.9% in the year to Mar 2025\. Up to then they fell 9% a year over the 2 years\./);
  const { warnings } = valueMap(board);
  has(warnings, /The middle case has it growing 6% a year\. Over the 2 years to Mar 2025 it fell 9% a year\. Say in its reason what changes, or lower it\./);
  has(warnings, /The careful case has it growing 2% a year, no slower than the record: over the 2 years to Mar 2025 it fell 9% a year\. Careful should mean slower than that\./);
  // With four years, the three-year stretch is the record, as before.
  assert.match(box(priceMap(set(brightleaf())).map, 'did').sub, /10\.1% a year over 3 years/);
});

test('a need that matches the record is called about the same, not more or less', () => {
  const board = set(brightleaf());
  series(board.figures, 'price').points[0].value = 403.5;
  const built = priceMap(board);
  const map = drawn(built, board);
  assert.equal(built.result.needs.growth.value, 10.1);
  assert.equal(link(map, 'did', 'grow').label, 'about the same');
});

test('a what-if beside an answer that is not one rate reads sensibly, and one on growth is answered with the profit it must keep', () => {
  // Heavy investment: no rate of growth earns the price. A what-if that invests lightly does have an answer.
  const heavy = set(brightleaf(), { ...ASSUMED, margin: 10, invest: 250 });
  heavy.whatifs = [{ id: 'w1', label: 'If it invests lightly', said: 'What if it needs far less investment?', set: { invest: 5 }, by: 'assistant', at: '' }];
  const built = priceMap(heavy);
  const map = drawn(built, heavy);
  assert.equal(built.result.needs.growth.value, undefined);
  assert.match(box(map, 'w1').value, /^needs [\d.]+% a year$/);
  assert.match(box(map, 'w1').sub, /^the map's answer: /);
  // Growth is what the map solves for, so a what-if on growth cannot be answered with a growth rate.
  const board = set(brightleaf());
  board.whatifs = [{ id: 'w1', label: 'If it grows 15% a year', said: 'What if it grows 15% a year?', set: { growth: 15 }, by: 'investor', at: '' }];
  const tried = drawn(priceMap(board), board);
  assert.match(box(tried, 'w1').value, /^keep [\d.]+ of 100$/);
  assert.match(box(tried, 'w1').detail, /^You asked: "What if it grows 15% a year\?"\. Growth is what this map works out, so the question is turned round: if sales grew 15% a year, it would need to keep [\d.]+ of every 100, against the 16 assumed\. The map's own answer is unchanged\.$/);
});

test('the last sentence of the price map is never the one that gives way', () => {
  // Plain dollars, so every figure is long.
  const big = (f) => ({ ...f, unit: '$', points: f.points.map((p) => ({ ...p, value: p.value * 1e7 })) });
  const figures = [...NUMBERS.figures.filter((f) => !['price', 'shares'].includes(f.id)).map(big), point('market-value', '2025-07-01', 6e10, '$', ['px'])];
  const board = set(brightleaf({ ...NUMBERS, figures }));
  const map = drawn(priceMap(board), board);
  assert.match(map.summary, /^At \$60,000,000,000, and under the assumptions shown, sales must grow 13% a year for 10 years\. .*This is what the price requires, not a forecast\.$/);
  // More cash than the shares cost: the business itself is priced at less than nothing, said in words.
  const rich = set(withNumbers([point('cash', '2025-03-31', 8150)]));
  const under = drawn(priceMap(rich), rich);
  assert.equal(box(under, 'biz').value, 'less than nothing');
  lacks(wordsOf(under), /minus Rs|Rs -|-Rs/);
});

// ---- What a share could be worth: wording -------------------------------------------------------------

test('the value map says things in words, not with minus signs, and only calls a swing large when it is', () => {
  // One point either way on what an owner needs, when that is not a whole number: no long tail of digits.
  const odd = set(brightleaf(), { ...ASSUMED, return: 8.2 }, CASES);
  const r = valueCases(odd.figures, plainAssume(odd.assume), CASES);
  assert.deepEqual([r.swing.less.return, r.swing.more.return], [7.2, 9.2]);
  const map = drawn(valueMap(odd), odd);
  assert.match(box(map, 'shared').detail, /It matters a great deal: if an owner needed 9\.2%.*and at 7\.2%/);
  // The assumption it leans on, when the nudge takes growth below nothing.
  const slow = set(brightleaf(), { ...ASSUMED, return: 12, years: 20, margin: 40 }, { careful: { growth: -1 }, middle: { growth: 1.5 }, hopeful: { growth: 4 } });
  const built = valueMap(slow);
  const lean = box(drawn(built, slow), 'lean');
  assert.equal(lean.label, 'If sales shrank 0.5% a year');
  assert.match(lean.detail, /if sales shrink 0\.5% a year \(the middle case has growth of 1\.5% a year\)/);
  lacks(wordsOf(built.map), /grow -|growth of -|-\d+(\.\d+)?% a year/);
});

test('with no loans, a case that comes to nothing says the business itself does, not that loans took it', () => {
  const board = brightleaf();
  series(board.figures, 'debt').points[0].value = 0;
  series(board.figures, 'cash').points[0].value = 50;
  set(board, { ...ASSUMED, margin: 4, invest: 300 }, { careful: { growth: 14, margin: 3 }, middle: { growth: 14 }, hopeful: { growth: 14, margin: 5 } });
  const map = drawn(valueMap(board), board);
  assert.match(map.summary, /^In all three cases the business itself comes to less than nothing under these assumptions, so nothing is left for shareholders\./);
  assert.match(box(map, 'middle-worth').detail, /what it must put in to grow is more than what it brings back, by more than the Rs 50 crore of cash it holds\. So nothing is left for its shareholders\./);
  lacks(wordsOf(map), /its loans come to more/);
  // Cases that differ only in growth, when growing costs more than it brings back, are refused with the reason: they would come out in the wrong order.
  set(board, { ...ASSUMED, margin: 4, invest: 300 }, { careful: { growth: 14 }, middle: { growth: 17 }, hopeful: { growth: 20 } });
  has(valueMap(board).errors, /The careful case comes out above the middle one, although it grows slower\..*So these cases cannot differ in growth alone\./);
});

// ---- What management promised ------------------------------------------------------------------------

const promise = (extra = {}) => ({ label: 'New packing plant running', what: 'Have the new packing plant working and shipping.', who: 'the chief executive', said: '2024-05-20', by: '2025-12', source: ['call24'], ...extra });
const SALES = promise({ label: 'Sales past Rs 2,700 crore', what: 'Take yearly sales past Rs 2,700 crore.', by: '2026-03', test: { measure: 'sales', atLeast: 2700 } });
function promised(input, board = brightleaf(), today = TODAY) {
  const p = planPromises(input, board, { today });
  assert.deepEqual(p.errors, []);
  putSources(board, input.sources);
  board.promises = p.promises;
  board.warned = p.warnings;
  return board;
}
const row = (board, today = TODAY, i = 0) => promiseRows(board, today)[i];

test('a promise that was pushed back stays pushed back when its new date passes too, and the board asks what happened', () => {
  const board = promised({ add: [promise({ moved: [{ to: '2026-06', said: '2025-05-21', why: 'The machines came late.', source: ['call24'] }] })] });
  const r = row(board);
  assert.deepEqual([r.state, r.name, r.result, r.overdue], ['moved', 'Pushed back', 'was by Jun 2026, no word since', 6]);
  assert.match(r.text, /^First promised for Dec 2025, then pushed back to Jun 2026\. The machines came late\. That date has passed too, six months ago, and nothing has been recorded about what happened\.$/);
  assert.match(tally(promiseRows(board, TODAY)).words, /one was pushed back/, 'it is still counted as pushed back, not as silent');
  has(runChecks(board, TODAY).issues.filter((i) => i.level === 'promise').map((i) => i.text), /That date has passed too, six months ago.*Look for it in the newest results or call\./);
  // A promise about a number, pushed back, whose new date has passed with no figure in the table.
  const number = promised({ add: [{ ...SALES, moved: [{ to: '2027-03', said: '2026-05-20', why: 'Leaf prices rose.', source: ['call24'] }] }] }, withNumbers([yearly('sales', { '2026-03': 2600 })]));
  const late = row(number, new Date('2027-09-15T12:00:00'));
  assert.deepEqual([late.state, late.result, late.overdue], ['moved', 'was by Mar 2027, no figure yet', 6]);
  assert.match(late.text, /It was then pushed back to Mar 2027\. Leaf prices rose\. That date passed six months ago, and its figure is not in the numbers table\.$/);
});

test('a number reached later is only called late when the figure for the promised date is there and fell short', () => {
  const day = new Date('2027-06-15T12:00:00');
  // The year that was promised is missing from the table: the tool does not guess whether it was in time.
  const gap = row(promised({ add: [SALES] }, withNumbers([yearly('sales', { '2027-03': 2900 })])), day);
  assert.deepEqual([gap.state, gap.name], ['silent', 'Date passed, no word found']);
  assert.match(gap.text, /It had reached Rs 2,900 crore in the year to Mar 2027\. The reported figure for the year to Mar 2026 is not in the numbers table, so it cannot be said whether that was in time\.$/);
  // With it there, and short, the later year makes it kept late.
  const late = row(promised({ add: [SALES] }, withNumbers([yearly('sales', { '2026-03': 2600, '2027-03': 2900 })])), day);
  assert.deepEqual([late.state, late.value], ['late', 'Rs 2,900 crore']);
  assert.match(late.text, /The year to Mar 2026 came to Rs 2,600 crore\. It got there in the year to Mar 2027, at Rs 2,900 crore: 12 months after the date first given\.$/);
});

test('words cannot stand in for the number a promise was about', () => {
  const board = promised({ add: [SALES] });
  for (const happened of ['done', 'missed']) has(planPromises({ results: [{ id: 'p1', happened, on: '2026-04', result: 'they said sales crossed it', source: ['call24'] }] }, board, { today: TODAY }).errors, /this promise is about a number, so the reported figure settles it, not a result in words\. Put the reading for Mar 2026 into the numbers table/);
  // Giving it up is still theirs to say.
  assert.deepEqual(planPromises({ results: [{ id: 'p1', happened: 'dropped', on: '2026-04', result: 'they stopped giving a sales target', source: ['call24'] }] }, board, { today: TODAY }).errors, []);
});

test('a promise put off with no new date is pushed back, and becomes kept late when it is finally done', () => {
  const board = promised({ add: [promise({ by: '2027-03' })] });
  promised({ results: [{ id: 'p1', happened: 'putoff', on: '2026-10', result: 'put off until the licence comes', source: ['call24'] }] }, board);
  const off = row(board);
  assert.deepEqual([off.state, off.name, off.result], ['moved', 'Pushed back', 'put off, no new date']);
  assert.match(off.text, /^First promised for Mar 2027\. In Oct 2026 they put it off and gave no new date: put off until the licence comes\.$/);
  const later = new Date('2027-08-01T12:00:00');
  promised({ results: [{ id: 'p1', happened: 'done', on: '2027-06', result: 'the first boxes went out', source: ['call24'] }] }, board, later);
  assert.deepEqual([row(board, later).state, row(board, later).text], ['late', 'Done in Jun 2027, three months after the date first given: the first boxes went out.']);
  // One recorded as not kept can still be given a new date when they name one later.
  const lapsed = promised({ add: [promise({ outcome: { happened: 'missed', on: '2026-01', result: 'only half of it was built', source: ['call24'] } })] });
  promised({ moved: [{ id: 'p1', to: '2027-06', said: '2026-11-12', why: 'The second half is ordered.', source: ['call24'] }] }, lapsed);
  assert.deepEqual([row(lapsed).state, row(lapsed).result], ['moved', 'now by Jun 2027']);
  assert.equal(row(lapsed).text, 'First promised for Dec 2025, now for Jun 2027. The date before came and went first: only half of it was built. The second half is ordered.');
  assert.match(tally(promiseRows(lapsed, TODAY)).words, /one was pushed back/, 'it still counts as not kept on time');
  // "Missed" is for a date that has come. Before it, the tool says which word to use.
  const early = promised({ add: [promise({ by: '2027-03' })] });
  has(planPromises({ results: [{ id: 'p1', happened: 'missed', on: '2026-10', result: 'put off with no new date', source: ['call24'] }] }, early, { today: TODAY }).errors, /which has not passed\..*If they put it off without one, use "putoff"\./);
});

test('taking a promise off the record leaves a trace the investor can see', () => {
  const board = promised({ add: [promise({ outcome: { happened: 'missed', on: '2026-01', result: 'only half of it was built', source: ['call24'] } }), promise({ label: 'Forty tea rooms open', what: 'Have forty tea rooms open across the country.', outcome: { happened: 'done', on: '2025-11', result: 'forty were open', source: ['call24'] } })] });
  promised({ remove: [{ id: 'p1', why: 'It is no longer worth showing.' }] }, board);
  has(board.warned, /"New packing plant running" stood as "not kept"\. A promise is taken off only when it was recorded by mistake: one that was not kept stays on the record\. The board will say that one was taken off, and why\./);
  assert.deepEqual(removedPromises(board), [{ id: 'p1', label: 'New packing plant running', why: 'It is no longer worth showing.', stood: 'missed' }]);
  const map = drawn(promisesMap(board, TODAY), board);
  assert.match(box(map, 'record').detail, /One promise was taken off the record as recorded by mistake: "New packing plant running" \(It is no longer worth showing\)\./);
});

test('the count of promises is never cut in half, however many different things happened', () => {
  const how = { kept: { outcome: { happened: 'done', on: '2025-11', result: 'it was finished early', source: ['call24'] } }, late: { outcome: { happened: 'done', on: '2026-03', result: 'it was finished late', source: ['call24'] } }, moved: { moved: [{ to: '2027-06', said: '2025-11-20', why: 'The machines came late.', source: ['call24'] }] }, missed: { outcome: { happened: 'missed', on: '2026-01', result: 'it was not built', source: ['call24'] } }, dropped: { outcome: { happened: 'dropped', on: '2025-10', result: 'they gave the plan up', source: ['call24'] } }, silent: {}, due: { by: '2026-11' }, waiting: { by: '2027-10' } };
  for (const [many, few] of [[1, true], [2, false]]) {
    const add = Object.entries(how).flatMap(([state, extra]) => Array.from({ length: state === 'waiting' ? 3 : many }, (_, i) => promise({ label: `A thing that is ${state} ${i + 1}`, what: `Have this thing, number ${i + 1} of the ${state} ones, done.`, ...extra })));
    const board = promised({ add });
    const map = drawn(promisesMap(board, TODAY), board);
    const n = tally(promiseRows(board, TODAY));
    assert.deepEqual([n.kept, n.late, n.moved, n.missed, n.dropped, n.silent, n.due, n.waiting], [many, many, many, many, many, many, many, 3]);
    lacks(map.summary, /…/);
    lacks(step(map, 'What happened'), /…/);
    // Every kind that has come due is counted in the top line, whatever else had to give way.
    for (const part of [/kept on time/, /kept late/, /pushed back/, /not kept/, /dropped/, /no word found/, /just fallen due/]) assert.match(map.summary, part);
    assert.equal(/too few to judge anyone by/.test(map.summary), few && n.few, map.summary);
  }
});

test('when more promises slipped than fit in a sentence, the walk-through says how many and where the rest are', () => {
  const board = promised({ add: Array.from({ length: 8 }, (_, i) => promise({ label: `Plant number ${i + 1} running`, what: `Have packing plant number ${i + 1} working and shipping.`, outcome: { happened: 'missed', on: '2026-01', result: 'it was not built', source: ['call24'] } })) });
  const text = step(drawn(promisesMap(board, TODAY), board), 'The ones that slipped');
  assert.match(text, /^Eight have slipped\. "Plant number 1 running" was not kept: it was not built\./);
  // A date that was moved and has passed as well reads as one plain sentence.
  const again = (moved, today = TODAY) => step(promisesMap(promised({ add: [promise({ moved: [{ to: moved, said: '2025-05-21', why: 'The machines came late.', source: ['call24'] }] })] }), today).map, 'The ones that slipped');
  assert.match(again('2026-06'), /"New packing plant running" was pushed back to Jun 2026, with no word since\./);
  assert.match(again('2026-11'), /"New packing plant running" was pushed back to Nov 2026, which has just passed\./);
  assert.match(again('2027-03'), /"New packing plant running" was pushed back, now by Mar 2027\./);
  assert.match(text, /(\w+) more are listed in the record box\. Two of these are not drawn on the map: open the record box to see them\.$/);
  lacks(text, /…/);
});

test('what the assistant records is refused when it gives advice or calls people names, and plain facts are not', () => {
  const board = promised({ add: [promise()] });
  const result = (text, note) => planPromises({ results: [{ id: 'p1', happened: 'missed', on: '2026-01', result: text, ...(note ? { note } : {}), source: ['call24'] }] }, board, { today: TODAY }).errors;
  const outside = (now, how = 'Its packs cost American shops more, so they order fewer.') => planForces({ add: [force({ now, touches: [{ map: 'money', node: 'sales', effect: 'hurts', how }] })] }, brightleaf(), { today: TODAY }).errors;
  has(result('they lied about the plant', 'Investors should sell on this news.'), /"result" passes judgement on people \("lied"\)\. Record what they said they would do and what happened\./);
  has(result('they lied about the plant', 'Investors should sell on this news.'), /"note" says what to do or what a share is worth \("Investors should"\)/);
  for (const bad of ['The tax is up again. Sell the shares before it bites.', 'The tax is up, and this share is one to sell before it bites.', 'The tax is up, so sell the stock while there is time.', 'Now is a good time to buy, as the tax has been cut.', 'The tax is cut and the shares look undervalued to most.', 'The tax is cut and the stock is still cheap.', 'One broker has a price target of Rs 900 after the tax cut.', 'After the tax cut it is a buy at any price.']) has(outside(bad), /"now" says what to do or what a share is worth/);
  // Plain facts that use the same words. Refusing these would teach whoever records them to work round the check.
  for (const fine of ['missed its market share target of 20%', 'the plant was lying idle in May', 'it used the money to buy its shares back', 'the third one should open by March', 'it had no stock to sell at the festival']) assert.deepEqual(result(fine), [], fine);
  for (const fine of ['The central bank says the rupee is overvalued against the dollar.', 'Home loans cost more, so flats take more time to sell.', 'Shareholders should get the tax refund by March, the order says.', 'Leaf is cheap this year because the rains were good.', 'Leaf comes from the hills, where it is cheap this year.']) assert.deepEqual(outside(fine), [], fine);
  assert.deepEqual(outside('The United States now adds a tax of 20 in every 100.', 'It is cheap to switch, so shops buy from its rivals.'), []);
  // Management's own words are theirs, and may say "should".
  assert.deepEqual(planPromises({ add: [promise({ quote: 'We should be shipping by December next year, and you should see it in the numbers.' })] }, brightleaf(), { today: TODAY }).errors, []);
});

// ---- What is outside its control -----------------------------------------------------------------------

function force(extra = {}) {
  return { kind: 'tariffs', label: 'US tax on imported tea', now: 'The United States now adds a tax of 20 in every 100 to tea packed abroad.', since: '2025-04', source: ['call24'], touches: [{ map: 'money', node: 'sales', effect: 'hurts', how: 'Its packs cost American shops more, so they order fewer.' }], ...extra };
}
function forced(input, board = brightleaf(), today = TODAY) {
  const p = planForces(input, board, { today });
  assert.deepEqual(p.errors, []);
  putSources(board, input.sources);
  board.forces = p.forces;
  return p;
}

test('changing where a force lands does not make old news new', () => {
  const board = brightleaf();
  delete board.sources.find((s) => s.id === 'call24').date; // a document with no date: its age is counted from when it was last looked at
  forced({ add: [force()] }, board, new Date('2026-01-10T12:00:00'));
  assert.equal(forceRows(board, new Date('2026-03-10T12:00:00'))[0].old, false);
  // Eight months on, only the place changes. The words are as old as they were.
  forced({ update: [{ id: 'f1', touches: [{ map: 'money', node: 'profit', effect: 'hurts', how: 'Fewer packs sold abroad leaves less profit at the end.' }] }] }, board, new Date('2026-09-10T12:00:00'));
  assert.equal(forceRows(board, new Date('2026-09-11T12:00:00'))[0].old, true);
  // New words are a new look.
  forced({ update: [{ id: 'f1', now: 'The tax was cut to 10 in every 100 in September, the company says.', source: ['call24'] }] }, board, new Date('2026-09-12T12:00:00'));
  assert.equal(forceRows(board, new Date('2026-09-13T12:00:00'))[0].old, false);
});

test('a change that is not confirmed is reported as not confirmed', () => {
  const board = brightleaf();
  forced({ add: [force()] }, board);
  const p = forced({ update: [{ id: 'f1', now: 'The tax is said to have been cut to 10 in every 100 this autumn.', basis: 'unverified' }] }, board);
  assert.deepEqual(p.moves.map(forceMoved), ['An outside force has changed, and what is said now is not confirmed: "US tax on imported tea". The tax is said to have been cut to 10 in every 100 this autumn.']);
});

test('an outside force lands on the business, not on the room for error the investor asked for', () => {
  const board = set(brightleaf(), ASSUMED, CASES);
  board.room = { value: 25, said: 'I only act with a quarter to spare.', by: 'investor', at: '' };
  putMap(board, drawn(valueMap(board), board), { tool: 'value' });
  has(planForces({ add: [force({ touches: [{ map: 'value', node: 'rule', effect: 'hurts', how: 'A tax on its packs leaves less room for error.' }] })] }, board, { today: TODAY }).errors, /"rule" is the investor's own rule, in their words\. An outside force lands on the business, not on what they asked for/);
});

test('when the map cannot draw every place a force lands, it says how many it has room for', () => {
  const board = brightleaf();
  const places = [['money', 'r-packs'], ['money', 'r-premium'], ['money', 'r-bulk'], ['money', 'sales'], ['money', 'c-tea'], ['money', 'c-ads'], ['money', 'c-run'], ['money', 'profit'], ['money', 'div'], ['business', 'packs'], ['business', 'premium'], ['business', 'bulk'], ['business', 'co'], ['business', 'dist'], ['business', 'chains'], ['business', 'direct'], ['business', 'homes'], ['business', 'cafes']];
  const add = Array.from({ length: 6 }, (_, i) => force({ kind: 'other', label: `Outside thing number ${i + 1}`, now: `Something outside the company, number ${i + 1}, is happening now.`, touches: places.slice(i * 3, i * 3 + 3).map(([map, node]) => ({ map, node, effect: 'hurts', how: 'It makes this part of the business cost more to run.' })) }));
  forced({ add }, board);
  const built = forcesMap(board, TODAY);
  const map = drawn(built, board);
  const shown = map.nodes.filter((n) => n.col === 1).length;
  assert.ok(shown < 18, `the map drew ${shown} places`);
  assert.equal(shown, 9);
  assert.match(map.summary, /Six things outside its control make 18 pushes on 18 places on this board: all 18 hurt\. The map has room for nine of those places; open a force to see the rest\./);
  // Every force keeps at least its first place before any gets a second.
  for (const f of board.forces) assert.ok(map.edges.some((e) => e.from === f.id), `${f.label} has no place on the map`);
  // A nineteenth push is refused, with the count said in the words the map uses.
  has(planForces({ add: [force({ label: 'One push too many', touches: [{ map: 'supply', node: 'leaf', effect: 'hurts', how: 'It makes leaf cost more to bring in.' }] })] }, board, { today: TODAY }).errors, /pushes in all \(one force on one place\), and 18 is as many as are kept/);
});

test('an address that leads to the investor\'s own network is not watched', async () => {
  const inside = (name, answers) => leadsInside(name, async () => answers.map((address) => ({ address, family: address.includes(':') ? 6 : 4 })));
  assert.equal(await inside('results.example.com', ['93.184.216.34']), false);
  assert.equal(await inside('intranet.example.com', ['10.0.0.7']), true);
  assert.equal(await inside('rebind.example.com', ['93.184.216.34', '127.0.0.1']), true, 'one inside answer is enough');
  assert.equal(await inside('meta.example.com', ['169.254.169.254']), true);
});

// ---- The running tool ------------------------------------------------------------------------------------

const s = sandbox(4951);
before(() => s.start());
after(() => s.stop());
const IN = { assume: Object.fromEntries(Object.entries(ASSUMED).map(([k, value]) => [k, k === 'method' ? value : { value, why: 'Set for this test, from the sample company.' }])) };
const onBoard = async (id) => (await s.state()).board.maps.find((m) => m.id === id);

test('through the real tool: a command that is refused leaves the board exactly as it was', async () => {
  await s.ok(['numbers', '-'], { drop: [{ id: 'cash', why: 'Taken out to see the price map refused.' }] });
  const before = (await s.state()).board;
  await s.refused(['price', '-'], IN, /"cash"/);
  const after = (await s.state()).board;
  assert.deepEqual([after.assume, after.maps.map((m) => m.id)], [before.assume, before.maps.map((m) => m.id)], 'no assumptions were kept from a command that failed');
  await s.ok(['numbers', '-'], { figures: [point('cash', '2025-03-31', 300)] });
  // Taking a reading out is said, and what was taken is kept.
  await s.ok(['numbers', '-'], { figures: [yearly('dividends', { '2025-03': 45 })] });
  assert.match(await s.ok(['numbers', '-'], { drop: [{ id: 'dividends', period: '2025-03', why: 'This was the half-year figure.' }] }), /dividends 2025-03: Rs 45 crore/);
  assert.deepEqual((await s.state()).board.dropped.map((d) => [d.id, d.period, d.value]).at(-1), ['dividends', '2025-03', 45]);
});

test('through the real tool: more cash than the shares cost is said in words, and the same what-if is not kept twice', async () => {
  await s.ok(['numbers', '-'], { figures: [{ id: 'cash', points: [{ period: '2025-03-31', value: 8150, source: ['ar25'] }] }] });
  const out = await s.ok(['price', '-'], { assume: { ...IN.assume, growth: { value: 10, why: 'Its own growth over the last three years.' } } });
  assert.match(out, /its cash is more than the shares and its loans together, so the business itself is priced at less than nothing/);
  assert.match(out, /the price is earned at almost any level of profit/);
  lacks(out, /minus Rs|almost none/);
  await s.ok(['numbers', '-'], { figures: [{ id: 'cash', points: [{ period: '2025-03-31', value: 300, source: ['ar25'] }] }] });
  assert.match(await s.ok(['price', '-'], IN), /sales must grow 13% a year for 10 years/);
  await s.ok(['whatif', 'What if margins stop improving?', 'margin=14', '--label', 'If margins stop improving']);
  await s.refused(['whatif', 'What if margins stop improving?', 'margin=14', '--label', 'If margins stop improving'], undefined, /That what-if is already on the map as w1/);
  await s.refused(['restore', 'abc'], undefined, /"abc" is not a version number/);
});

test('through the real tool: new results with a force on a link of a map the same document touches are applied whole', async () => {
  const doc = { disclosure: { id: 'd1', title: 'Results d1 (sample)', publisher: 'Brightleaf Tea', date: '2026-12-20', url: 'https://example.com/d1', type: 'company' }, headline: 'Nothing material changed for an owner.',
    confirmed: ['money/profit'], forces: { add: [{ kind: 'currency', label: 'A weaker rupee', now: 'The rupee has lost about four per cent against the dollar in a year.', touches: [{ map: 'money', edge: 'sales>c-tea', effect: 'either', how: 'Tea bought abroad costs more, but rivals pay the same.' }] }] } };
  const out = await s.ok(['reconcile', '-'], doc);
  assert.match(out, /A new outside force: "A weaker rupee"/);
  const forces = await onBoard('forces');
  assert.ok(forces && forces.nodes.some((n) => n.label === 'A weaker rupee'));
  // A later document that confirms a box on that map and has a forces part of its own.
  assert.match(await s.ok(['reconcile', '-'], { ...doc, disclosure: { ...doc.disclosure, id: 'd2', title: 'Results d2 (sample)', url: 'https://example.com/d2' }, forces: { update: [{ id: 'f1', since: '2026-01' }] } }), /Reconciled with Results d2/);
});

test('through the real tool: opening a saved board works its own maps out again, says what changed, and carries old box names over', async () => {
  await s.ok(['numbers', '-'], { figures: [yearly('cash-ops', { '2025-03': 300 }), yearly('capex', { '2025-03': 120 })] });
  await s.ok(['debt', '-'], { unit: 'Rs crore', asOf: '2025-03', source: ['ar25'], due: [{ by: '2026-03', amount: 50, what: 'Bank loan' }, { by: '2029-03', amount: 100, what: 'Ten-year bond' }] });
  await s.ok(['forces', '-'], { add: [{ kind: 'rates', label: 'Dearer bank loans', now: 'The central bank has raised what it charges banks twice this year.', source: ['ar25'], touches: [{ map: 'debt', node: 'due-2026-03', effect: 'hurts', how: 'This bank loan floats with the central bank rate, so its interest bill rises.' }] }] });
  const id = (await s.state()).board.id;
  await s.ok(['new', 'Another Company', '--line', 'Sells something else.']);
  // The saved board as an older copy of the tool would have left it: an answer it no longer gives, and repayment boxes named by their place in the list.
  const file = path.join(s.home, 'boards', `${id}.json`);
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  const price = saved.maps.find((m) => m.id === 'price');
  price.summary = 'An answer worked out by an older copy of the tool.';
  price.nodes.find((n) => n.id === 'grow').value = '99% a year for 10 years';
  const debt = saved.maps.find((m) => m.id === 'debt');
  const old = { 'due-2026-03': 'due1', 'due-2029-03': 'due2' };
  for (const n of debt.nodes) n.id = old[n.id] || n.id;
  for (const e of debt.edges) { e.from = old[e.from] || e.from; e.to = old[e.to] || e.to; }
  for (const e of debt.edges) e.id = `${e.from}>${e.to}`;
  for (const w of debt.walkthrough) w.focus = (w.focus || []).map((x) => old[x] || x);
  const loans = saved.forces.find((f) => f.label === 'Dearer bank loans');
  loans.touches[0].node = 'due1';
  loans.touches.push({ map: 'debt', edge: 'owed>due1', effect: 'hurts', how: 'The same loan, by the link that leads to it.' });
  fs.writeFileSync(file, JSON.stringify(saved));
  const out = await s.ok(['load', id]);
  assert.match(out, /What the price needs map worked out again/);
  const board = (await s.state()).board;
  assert.match(board.maps.find((m) => m.id === 'price').summary, /sales must grow 13% a year for 10 years/);
  assert.deepEqual(board.forces.find((f) => f.label === 'Dearer bank loans').touches.map((t) => t.node || t.edge), ['due-2026-03', 'owed>due-2026-03'], 'the force still points at the same loan, by its box and by its link');
  lacks(out, /no longer on the Debt map/);
});

test('through the real tool: whatever points at a loan follows it when a second loan falls due in the same month', async () => {
  const debt = (due) => ({ unit: 'Rs crore', asOf: '2025-03', source: ['ar25'], due });
  const touching = async () => (await s.state()).board.forces.find((f) => f.label === 'Dearer bank loans').touches.map((t) => t.node || t.edge);
  await s.ok(['debt', '-'], debt([{ by: '2026-03', amount: 50, what: 'Bank loan' }, { by: '2029-03', amount: 100, what: 'Ten-year bond' }]));
  const f = (await s.state()).board.forces.find((x) => x.label === 'Dearer bank loans').id;
  const how = 'This bank loan floats with the central bank rate, so its interest bill rises.';
  await s.ok(['forces', '-'], { update: [{ id: f, touches: [{ map: 'debt', node: 'due-2026-03', effect: 'hurts', how }, { map: 'debt', edge: 'owed>due-2026-03', effect: 'hurts', how }] }] });
  await s.ok(['debt', '-'], debt([{ by: '2026-03', amount: 40, what: 'Bond sold in 2016' }, { by: '2026-03', amount: 50, what: 'Bank loan' }, { by: '2029-03', amount: 100, what: 'Ten-year bond' }]));
  assert.deepEqual(await touching(), ['due-2026-03-bank-loan', 'owed>due-2026-03-bank-loan']);
  // Asking for the plain name now says which names there are.
  await s.refused(['forces', '-'], { update: [{ id: f, touches: [{ map: 'debt', node: 'due-2026-03', effect: 'hurts', how }] }] }, /there is no box "due-2026-03" on the Debt map\. It has: due-2026-03-bond-sold-in-2016, due-2026-03-bank-loan\./);
  // The bond is repaid: the bank loan goes back to its plain name, and is still followed.
  await s.ok(['debt', '-'], debt([{ by: '2026-03', amount: 50, what: 'Bank loan' }, { by: '2029-03', amount: 100, what: 'Ten-year bond' }]));
  assert.deepEqual(await touching(), ['due-2026-03', 'owed>due-2026-03']);
  // Another loan takes that month: the name still fits, but it is not the same loan, and the tool says so.
  assert.match(await s.ok(['debt', '-'], debt([{ by: '2026-03', amount: 70, what: 'Fixed-rate bond' }, { by: '2029-03', amount: 100, what: 'Ten-year bond' }])), /The outside force "Dearer bank loans" points at the repayment due by Mar 2026\. That was "Bank loan" and is now "Fixed-rate bond"\. If it is a different loan, update where the force lands/);
  await s.ok(['debt', '-'], debt([{ by: '2026-03', amount: 50, what: 'Bank loan' }, { by: '2029-03', amount: 100, what: 'Ten-year bond' }]));
});

test('through the real tool: input of the wrong kind is refused in words, never as "undefined" or "[object Object]"', async () => {
  const wrong = [
    [['numbers', '-'], { figures: [{ id: 'sales', points: [{ value: 5, source: [{}] }] }] }], [['numbers', '-'], { sources: [{}] }], [['forces', '-'], { update: [{}], remove: [{ id: {} }] }],
    [['forces', '-'], { add: [force({ touches: [[], { effect: 'hurts' }, { map: {}, node: 'sales' }] })] }], [['promises', '-'], { add: [{}] }], [['promises', '-'], { add: [promise({ test: { measure: {}, atLeast: 5 } })] }],
    [['reconcile', '-'], { disclosure: {}, changes: [[], 5, { map: {}, node: {} }] }], [['edit', '-'], {}], [['edit', '-'], { map: 'money', nodes: { add: [{}, { id: {} }] }, edges: { add: [{}] } }], [['map', '-'], {}], [['map', '-'], { id: 'money', nodes: [{}, { id: {} }], edges: [{}] }],
    [['value', '-'], { cases: { careful: {}, middle: [], hopeful: 5 } }], [['price', '-'], { assume: { return: {} }, peers: [{}] }], [['debt', '-'], { due: [{}, 5], other: {} }]
  ];
  for (const [args, input] of wrong) {
    const r = await s.wb(args, input);
    assert.notEqual(r.code, 0, `wb ${args[0]} took ${JSON.stringify(input)}`);
    lacks(r.out + r.err, /undefined|\[object|native code|NaN|hit a problem/);
  }
});

test('through the real tool: an answer needs a question, and the page is told when the checks change', async () => {
  await s.refused(['answer', '-'], { text: 'Tea is bought at auction and from its own estates.', sources: [] }, /question/);
  const health = await (await fetch(`http://127.0.0.1:${JSON.parse(fs.readFileSync(path.join(s.home, 'server.json'), 'utf8')).port}/api/health`)).json();
  assert.equal(health.build, BUILD);
  assert.match(BUILD, /^[0-9a-f]{12}$/);
});

test('the examples in the format guide can be followed from top to bottom through the real tool', async () => {
  const g = sandbox(4953);
  const fresh = async () => { await g.ok(['new', 'Brightleaf Tea', '--line', 'Sells tea.', '--ticker', 'BLEAF']); for (const m of sample.maps) await g.ok(['map', '-'], m); };
  const run = async (heading, args, n = 0) => { const out = await g.ok(args, example(heading, n)); lacks(out, /undefined|NaN/); return out; };
  try {
    await g.ok(['open']);
    // The numbers, then every map that is worked out from them, in the order the guide gives.
    await fresh();
    await run('The numbers table', ['numbers', '-']);
    assert.match(await g.ok(['cash']), /Profit to cash map drawn/);
    assert.match(await run('Assumptions for the price map', ['price', '-']), /sales must grow [\d.]+% a year for 10 years/);
    await g.ok(['whatif', 'What if margins stop improving?', 'margin=14', '--label', 'If margins stop improving']);
    assert.match(await run('Three cases', ['value', '-']), /Careful case/);
    await run('Debt', ['debt', '-']);
    await run('Promises', ['promises', '-']);
    await run('Promises', ['promises', '-'], 1);
    await run('Outside forces', ['forces', '-']);
    await run('Outside forces', ['forces', '-'], 1);
    const { board, checks } = await g.state();
    assert.deepEqual(board.maps.map((m) => m.id).sort(), [...sample.maps.map((m) => m.id), ...Object.keys(TOOL_MAPS)].sort());
    assert.deepEqual(checks.issues.filter((i) => i.level === 'conflict').map((i) => i.text), [], 'the examples agree with one another: the loans on the Debt map are the loans in the numbers table');
    // An edit, on a board of its own: it takes away a box the forces example points at.
    await fresh();
    await run('An edit (`wb edit -`)', ['edit', '-']);
    // New results, once there is a view to address, a promise to settle and a force to update. The promise about sales is tested on the numbers table.
    await fresh();
    await run('The numbers table', ['numbers', '-']);
    await run('Promises', ['promises', '-']);
    await run('Outside forces', ['forces', '-']);
    await g.ok(['view', 'add', 'I expect dearer tea to squeeze what it keeps.', '--label', 'Dearer tea squeezes it', '--map', 'money']);
    assert.match(await run('A reconciliation (`wb reconcile -`)', ['reconcile', '-']), /Reconciled with Annual report 2026/);
  } finally { await g.stop(); }
});

test('a server left running by another copy of the code is replaced, and the board on its wall comes back', async () => {
  const o = sandbox(4952);
  const older = fs.mkdtempSync(path.join(os.tmpdir(), 'whiteboard-older-'));
  try {
    fs.cpSync(path.join(root, 'skills', 'whiteboard'), older, { recursive: true });
    fs.appendFileSync(path.join(older, 'scripts', 'lib', 'model.mjs'), '\n// a copy that differs by one line, with the same version number\n');
    const env = { ...process.env, WHITEBOARD_HOME: o.home, WHITEBOARD_PORT: '4952', WHITEBOARD_NO_BROWSER: '1', WHITEBOARD_AGENT: 'claude' };
    const run = (args) => { const c = promisify(execFile)(process.execPath, [path.join(older, 'scripts', 'wb.mjs'), ...args], { env }); c.child.stdin.end(''); return c; };
    await run(['open']);
    await run(['new', 'Brightleaf Tea', '--line', 'Sells tea.']);
    const info = () => JSON.parse(fs.readFileSync(path.join(o.home, 'server.json'), 'utf8'));
    const was = info();
    assert.notEqual(was.build, BUILD);
    // Only asking what is on the board is enough: the older server is stopped and a current one takes its place, with the same board.
    const out = await o.ok(['status']);
    assert.notEqual(info().pid, was.pid);
    assert.equal(info().build, BUILD);
    assert.match(out, /Board: Brightleaf Tea/);
    // Two commands at the same moment start one server between them, not two.
    await o.wb(['stop']);
    await new Promise((r) => setTimeout(r, 500));
    const both = await Promise.all([o.wb(['status']), o.wb(['open']), o.wb(['open'])]);
    assert.deepEqual(both.map((r) => r.code), [0, 0, 0]);
    assert.ok(!fs.existsSync(path.join(o.home, 'server.json.starting')), 'the lock is given back');
  } finally {
    await o.stop();
    fs.rmSync(older, { recursive: true, force: true });
  }
});
