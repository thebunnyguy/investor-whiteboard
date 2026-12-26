// What a share could be worth: always a range over three cases, worked out by the whiteboard from
// the numbers table and assumptions that stay in view. Run with: npm test
// Every figure here is for Brightleaf Tea, the made-up company. None of it is real.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { runChecks } from '../skills/whiteboard/scripts/lib/change.mjs';
import { priceMap, valueMap } from '../skills/whiteboard/scripts/lib/draw.mjs';
import { LIMITS, upgradeBoard } from '../skills/whiteboard/scripts/lib/model.mjs';
import { priceNeeds, valueCases } from '../skills/whiteboard/scripts/lib/sums.mjs';
import { ADVICE, ASSUMED, brightleaf, copy, example, instructions, point, putNumbers, sandbox, toolCheck, wordsOf } from './brightleaf.mjs';

const CASES = { careful: { growth: 5, margin: 13 }, middle: { growth: 9 }, hopeful: { growth: 13, margin: 17 } };
const WHY = { careful: 'Dear leaf keeps eating into what it keeps.', middle: 'A little below what it has managed so far.', hopeful: 'The cafes work, and more people move to dearer tea.' };
const three = (sig) => Number(sig.toPrecision(3));

/** Brightleaf with assumptions and cases set, the way the server stores them. */
function valued(cases = CASES, assume = ASSUMED) {
  const board = brightleaf();
  board.assume = Object.fromEntries(Object.entries(assume).map(([k, value]) => [k, { value, by: 'assistant', why: 'Set for this test.' }]));
  board.cases = Object.fromEntries(Object.entries(cases).map(([k, set]) => [k, { set, by: 'assistant', why: WHY[k], said: '' }]));
  return board;
}

/**
 * The same sum done the long way: one year at a time for 900 years, with no shortcut for "for ever".
 * It shares no code with the tool, so the two can only agree if both are right.
 */
function longWay(x) {
  let sales = 2400;
  let all = 0;
  let later = 0;
  for (let y = 1; y <= 900; y++) {
    const next = sales * (1 + (y <= x.years ? x.growth : x.after) / 100);
    const left = (next * x.margin / 100) * (1 - x.tax / 100) - (next - sales) * (x.invest / 100);
    const today = left / (1 + x.return / 100) ** y;
    all += today;
    if (y > x.years) later += today;
    sales = next;
  }
  return { share: (all - 150 + 300) / 12.5, far: Math.round((later / all) * 100) };
}

test('what each case comes to agrees with the same sum done the long way', () => {
  const r = valueCases(brightleaf().figures, ASSUMED, CASES);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.cases.map((c) => c.key), ['careful', 'middle', 'hopeful']);
  for (const c of r.cases) {
    const check = longWay({ ...ASSUMED, ...CASES[c.key] });
    assert.equal(c.shown, three(check.share), `${c.key} case`);
    assert.equal(c.far, check.far, `${c.key}: the part that lies far away`);
    // Room for error can be checked by hand from the two figures on the map.
    assert.equal(c.room, Math.round(((c.shown - 480) / c.shown) * 1000) / 10);
  }
  assert.equal(r.place, 'upper', 'Rs 480 falls between the middle and the hopeful case');
});

test('run forwards or backwards, the sums give the same answer', () => {
  const { figures } = brightleaf();
  const needs = priceNeeds(figures, ASSUMED).needs.growth.value;
  const r = valueCases(figures, ASSUMED, { careful: { growth: needs - 4 }, middle: { growth: needs }, hopeful: { growth: needs + 4 } });
  assert.ok(Math.abs(r.cases[1].shown - 480) / 480 < 0.01, `growth of ${needs}% should give back about Rs 480, got ${r.cases[1].shown}`);
});

test('a lender is valued from what its shareholders can be paid', () => {
  const assume = { method: 'lender', return: 12, years: 8, after: 5, earns: 15 };
  // Its funds are Rs 1,920 crore, so the Rs 288 crore of profit is 15 on each 100: what the middle case assumes.
  const funded = () => putNumbers(brightleaf(), { figures: [point('book', '2025-03-31', 1920)] }).figures;
  assert.match(valueCases(brightleaf().figures, assume, { careful: { growth: 5 }, middle: { growth: 9 }, hopeful: { growth: 12 } }).errors.join(), /needs "book"/, 'a lender cannot be worked out without its funds');
  const r = valueCases(funded(), assume, { careful: { growth: 5, earns: 12 }, middle: { growth: 9 }, hopeful: { growth: 12, earns: 16 } });
  assert.deepEqual(r.errors, []);
  let e = 288;
  let all = 0;
  // Each year it pays out its profit less the rise in its funds, and its funds are its profit over what it earns on each 100 of them.
  for (let y = 1; y <= 900; y++) { const g = (y <= 8 ? 9 : 5) / 100; const next = e * (1 + g); all += (next - (next - e) / 0.15) / 1.12 ** y; e = next; }
  assert.equal(r.cases[1].shown, three(all / 12.5), 'no loans are taken off and no cash is added: borrowing is what a lender does');
  // A case in which it earns 12 on each 100 and not 15 starts from four-fifths of the profit, not from all of it.
  let less = 288 * (12 / 15);
  let low = 0;
  for (let y = 1; y <= 900; y++) { const g = 5 / 100; const next = less * (1 + g); low += (next - (next - less) / 0.12) / 1.12 ** y; less = next; }
  assert.equal(r.cases[0].shown, three(low / 12.5), 'earning less on its funds means less profit, in step');
  const bad = valueCases(funded(), assume, { careful: { growth: 3, earns: 4 }, middle: { growth: 9 }, hopeful: { growth: 12 } });
  assert.match(bad.errors.join(), /cannot grow for ever faster than it earns/);
});

test('the map for a lender speaks of profit and what it earns, not of sales and loans', () => {
  const board = valued({ careful: { growth: 5, earns: 12 }, middle: { growth: 9 }, hopeful: { growth: 12, earns: 16 } }, { method: 'lender', return: 12, years: 8, after: 5, earns: 15 });
  putNumbers(board, { figures: [point('book', '2025-03-31', 1920)] });
  const { map, errors } = valueMap(board);
  assert.deepEqual(errors, []);
  assert.deepEqual(toolCheck(board, map).errors, []);
  const words = wordsOf(map);
  assert.match(map.nodes.find((n) => n.id === 'careful').detail, /Profit grows 5% a year for 8 years/);
  assert.ok(!/undefined|null|NaN|\bsales\b|loans are taken off|cash is added/i.test(words), words.match(/.*(undefined|null|NaN|\bsales\b|loans are taken off|cash is added).*/i)?.[0]);
  assert.ok(!ADVICE.test(words));
});

test('the example in the format guide works as written, and gives the figures the instructions quote', () => {
  const { cases } = example('Three cases');
  const r = valueCases(brightleaf().figures, ASSUMED, Object.fromEntries(Object.entries(cases).map(([k, { why, ...set }]) => [k, set])));
  assert.deepEqual([r.errors, r.warnings], [[], []]);
  const [careful, middle, hopeful] = r.cases.map((c) => Math.round(c.shown / 10) * 10);
  assert.ok(instructions().includes(`about Rs ${careful} a share; at 9% and 16, about Rs ${middle}; at 13% and 17, about Rs ${hopeful}`), `the instructions should quote ${careful}, ${middle} and ${hopeful}`);
});

test('it takes all three cases, each with a growth rate, and nothing that is not the business\'s to change', () => {
  const { figures } = brightleaf();
  const refuses = (change, expected) => { const c = copy(CASES); change(c); const r = valueCases(figures, ASSUMED, c); assert.ok(r.errors.some((e) => expected.test(e)), `expected ${expected}, got: ${r.errors.join(' / ')}`); };
  refuses((c) => { delete c.careful; }, /The careful case is missing\. All three are needed/);
  refuses((c) => { delete c.hopeful; delete c.careful; }, /The hopeful case is missing/);
  refuses((c) => { delete c.middle.growth; }, /middle: "growth" is missing/);
  refuses((c) => { c.hopeful.return = 9; }, /about the owner, not the business/);
  refuses((c) => { c.careful.luck = 3; }, /"luck" is not something a case can change/);
  refuses((c) => { c.middle.growth = '9%'; }, /must be a plain number/);
  refuses((c) => { c.hopeful.growth = 90; }, /between -20 and 60/);
  refuses((c) => { c.hopeful.after = 11.5; }, /at least one point below "return"/);
  refuses((c) => { c.careful = { growth: 20 }; }, /careful case comes out above the middle one/);
  assert.match(valueCases(figures, {}, CASES).errors.join(), /return/, 'the shared assumptions are never filled in quietly');
  assert.match(valueCases(figures.filter((f) => f.id !== 'debt'), ASSUMED, CASES).errors.join(), /needs "cash".*and "debt"/);
});

test('a case that is kinder than the record is questioned out loud', () => {
  const { figures } = brightleaf(); // sales grew about 10% a year over three years
  const warns = (cases, expected) => { const r = valueCases(figures, ASSUMED, cases); assert.deepEqual(r.errors, []); assert.ok(r.warnings.some((w) => expected.test(w)), `expected ${expected}, got: ${r.warnings.join(' / ')}`); };
  warns({ ...CASES, middle: { growth: 12 } }, /middle case has it growing 12% a year\. Over the 3 years to Mar 2025 it managed 10\.1% a year/);
  warns({ careful: { growth: 11 }, middle: { growth: 12 }, hopeful: { growth: 15 } }, /Careful should mean slower than that/);
  warns({ careful: { growth: 8 }, middle: { growth: 8.2 }, hopeful: { growth: 8.5 } }, /claims more certainty than anyone has/);
  warns({ ...CASES, careful: { growth: 2, margin: 13 } }, /Growth that speeds up later flatters the answer/);
  assert.deepEqual(valueCases(figures, ASSUMED, CASES).warnings, []);
});

test('when the loans come to more than the business does, nothing is left, and it says so plainly', () => {
  const board = valued();
  putNumbers(board, { figures: [point('debt', '2025-06-30', 9000)] });
  const built = valueMap(board);
  assert.deepEqual(built.errors, []);
  assert.deepEqual(toolCheck(board, built.map).errors, []);
  assert.equal(built.map.nodes.find((n) => n.id === 'careful-worth').value, 'nothing left');
  assert.match(built.map.nodes.find((n) => n.id === 'careful-worth').detail, /Lenders are paid first/);
  assert.ok(!/Rs -|NaN|Infinity|undefined|null/.test(wordsOf(built.map)));
});

test('without the number of shares, the range is for the whole company and not for one share', () => {
  const board = valued();
  board.figures = board.figures.filter((f) => !['price', 'shares'].includes(f.id));
  putNumbers(board, { figures: [point('market-value', '2025-07-01', 6000)] });
  const built = valueMap(board);
  assert.ok(built.warnings.some((w) => /for all the shares together and not for one/.test(w)));
  assert.match(built.map.question, /What would the whole company be worth/);
  assert.match(built.map.nodes.find((n) => n.id === 'middle-worth').value, /Rs [\d,]+ crore$/);
  assert.ok(!/a share\b/.test(built.map.nodes.filter((n) => n.kind === 'worth').map((n) => n.value).join()));
});

test('the map gives a range that follows from its assumptions, never one number and never advice', () => {
  const board = valued();
  const { map } = valueMap(board);
  const { errors, warnings } = toolCheck(board, map);
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings.filter((w) => !/12 or fewer reads better/.test(w)), []);
  assert.ok(!ADVICE.test(wordsOf(map)), `reads like advice: ${wordsOf(map).match(ADVICE)}`);
  assert.equal(map.nodes.filter((n) => n.kind === 'worth').length, 3);
  assert.match(map.summary, /comes to Rs 2\d\d to Rs \d{3}, against Rs 480 today\..*It is not a forecast or a target\./);
  for (const n of map.nodes.filter((x) => x.kind === 'worth')) assert.match(n.detail, /not a forecast, and not a price to aim for/);
  // Each case says why it could go that way, and shows everything it assumes.
  for (const k of Object.keys(CASES)) assert.match(map.nodes.find((n) => n.id === k).detail, new RegExp(`^${WHY[k]} Sales grow ${CASES[k].growth}% a year for 10 years, then grow 5% a year\\. It keeps ${CASES[k].margin ?? 16} of every 100`));
  assert.match(map.nodes.find((n) => n.id === 'far').detail, /Nobody can see that far/);
  assert.ok(map.walkthrough.length >= 4);
});

test('room for error is checked against the investor\'s own rule, and only when they gave one', () => {
  const board = valued();
  assert.ok(!valueMap(board).map.nodes.some((n) => n.kind === 'rule'));
  board.room = { value: 5, said: 'I want at least a little to spare', by: 'investor', at: '' };
  const five = valueMap(board);
  const rule = five.map.nodes.find((n) => n.id === 'rule');
  assert.deepEqual([rule.kind, rule.value, rule.basis], ['rule', '5% or more', 'investor']);
  assert.match(rule.detail, /^You said: "I want at least a little to spare\."/);
  assert.match(rule.detail, /in the hopeful case only.*It does not say what to do about it/);
  assert.deepEqual(toolCheck(board, five.map).errors, []);
  board.room = { value: 60, said: 'I want the price to be less than half', by: 'investor', at: '' };
  assert.match(valueMap(board).map.nodes.find((n) => n.id === 'rule').sub, /in none of the three cases/);
});

test('the longest reasons and words that are allowed still fit on the map', () => {
  const long = (n) => 'The rain may fail again and leaf gets dear. '.repeat(20).slice(0, n - 1) + 'x';
  for (const by of ['assistant', 'investor']) {
    const board = valued({ careful: { growth: -12.5, margin: 13.5, tax: 27.5, invest: 137.5, years: 12, after: 3.5 }, middle: { growth: 9.5, margin: 16.5, tax: 26.5, invest: 42.5, years: 12, after: 4.5 }, hopeful: { growth: 13.5, margin: 17.5, tax: 22.5, invest: 37.5, years: 14, after: 5.5 } });
    for (const c of Object.values(board.cases)) Object.assign(c, by === 'investor' ? { by, why: '', said: long(LIMITS.said) } : { why: long(200) });
    board.room = { value: 33.5, said: long(LIMITS.said), by: 'investor', at: '' };
    for (const f of board.figures) if (f.unit === 'Rs crore') for (const p of f.points) p.value *= 12345;
    const { map, errors } = valueMap(board);
    assert.deepEqual(errors, []);
    assert.deepEqual(toolCheck(board, map).errors, []);
    assert.deepEqual(toolCheck(board, priceMap(board).map).errors, []);
  }
});

test('the price map points at the range once there is one, and stays as it was until then', () => {
  const board = valued();
  const box = priceMap(board).map.nodes.find((n) => n.id === 'range');
  assert.match(box.value, /^Rs 2\d\d to \d{3}$/);
  assert.deepEqual(box.see, { map: 'value' });
  assert.ok(!ADVICE.test(`${box.detail} ${box.sub}`));
  board.cases = {};
  assert.ok(!priceMap(board).map.nodes.some((n) => n.id === 'range'));
});

test('the checks say when the share price is old, and when the range no longer follows from the numbers', () => {
  const board = valued();
  board.maps.push({ ...valueMap(board).map, tool: 'value', nodes: [], edges: [] });
  const issues = (today) => runChecks(board, new Date(today)).issues.filter((i) => i.map === 'value').map((i) => `${i.level}: ${i.text}`);
  assert.deepEqual(issues('2025-07-20T12:00:00'), []);
  assert.match(issues('2025-09-20T12:00:00').join(), /old: The share price on this board is from 1 Jul 2025/);
  board.assume.return.value = 5;
  assert.match(issues('2025-07-20T12:00:00').join(), /conflict: The "What it could be worth" map cannot be worked out from what is recorded now, so it still shows what it showed before/);
});

test('a board saved before there were cases opens with none', () => {
  const b = upgradeBoard({ id: 'oldco', company: { name: 'Oldco' }, maps: [], sources: [] });
  assert.deepEqual([b.cases, b.room, b.promises, b.forces], [{}, null, [], []]);
});

// ---- The server and the command-line tool, end to end ------------------------------------

const box = sandbox(4930);
before(box.start);
after(box.stop);
const withWhy = (cases) => Object.fromEntries(Object.entries(cases).map(([k, v]) => [k, { ...v, why: WHY[k] }]));

test('the cases go in with reasons, follow the numbers, and what the investor set stays theirs', async () => {
  const { ok, refused, state } = box;
  const map = async (id) => (await state()).board.maps.find((m) => m.id === id);
  await refused(['value', '-'], { cases: withWhy(CASES) }, /Set what the three cases share first, with: price -/);
  const why = (value) => ({ value, why: 'Set for this test, with a reason.' });
  await ok(['price', '-'], { assume: { method: 'business', return: { value: 12, theirs: 'I want twelve a year from my money.' }, years: why(10), after: why(5), margin: why(16), tax: why(25), invest: why(40) } });
  await refused(['value'], undefined, /No cases have been given yet/);
  await refused(['value', '-'], { cases: { ...withWhy(CASES), middle: { growth: 9 } } }, /cases\.middle: say "why"/);
  await refused(['value', '-'], { cases: { ...withWhy(CASES), lucky: { growth: 30 } } }, /"lucky" is not a case/);
  assert.equal(await map('value'), undefined, 'a refusal leaves nothing behind');
  assert.deepEqual((await state()).board.cases, {});

  const out = await ok(['value', '-'], { cases: withWhy(CASES) });
  assert.match(out, /Careful case \(sales grow 5% a year for 10 years, keeps 13 of every 100\): about Rs 2\d\d a share/);
  assert.match(out, /Never as what the shares are worth, a forecast, a target, or a reason to buy or sell/);
  assert.equal((await map('value')).tool, 'value');
  assert.ok((await map('price')).nodes.some((n) => n.id === 'range'));
  const view = (await state()).sumsView;
  assert.deepEqual(view.cases.map((c) => [c.name, c.by]), [['Careful case', 'assistant'], ['Middle case', 'assistant'], ['Hopeful case', 'assistant']]);
  assert.match(view.cases[1].comes, /^About Rs \d+ a share$/);

  // How much room is enough is the investor's to say.
  await refused(['value', '-'], { room: 25 }, /for the investor to say.*Never suggest a number/);
  assert.match(await ok(['value', '-'], { room: { value: 25, theirs: 'I only act with a quarter to spare.' } }), /They asked for at least 25% room for error/);

  // Neither a case nor an assumption the investor set can be changed for them.
  await ok(['value', '-'], { cases: { hopeful: { growth: 14, theirs: 'If the cafes work I can see fourteen a year.' } } });
  await refused(['value', '-'], { cases: { hopeful: { growth: 11, why: 'The assistant would rather use eleven.' } } }, /The investor described the hopeful case themselves/);
  const moved = await ok(['price', '-'], { assume: { margin: { value: 15, theirs: 'I would not count on more than fifteen.' } } });
  assert.match(moved, /The three cases start from these assumptions too/);
  await refused(['value', '-'], { cases: { middle: { growth: 9, margin: 18, why: 'It could keep more than the investor thinks.' } } }, /the investor set "margin" to 15 themselves.*Vary it in the careful and hopeful cases/);

  // The map is the whiteboard's own: worked out again when a number moves, never written or put back by hand.
  const was = (await map('value')).nodes.find((n) => n.id === 'price').value;
  await ok(['numbers', '-'], { figures: [{ id: 'price', points: [{ period: '2025-08-01', value: 300, source: ['px'] }] }] });
  assert.deepEqual([was, (await map('value')).nodes.find((n) => n.id === 'price').value], ['Rs 480', 'Rs 300']);
  await refused(['map', '-'], { id: 'value', title: 'Mine', nodes: [] }, /worked out by the whiteboard itself, from the numbers table.*value -/);
  await refused(['edit', '-'], { map: 'value', nodes: { update: [{ id: 'middle-worth', value: 'Rs 900 a share' }] } }, /worked out by the whiteboard itself/);
  await refused(['undo', 'value'], undefined, /cannot be put back by hand/);
});

test('when the investor sets a number the middle case had its own idea about, theirs is used', async () => {
  const { ok, state } = box;
  await ok(['value', '-'], { cases: { middle: { growth: 9, tax: 24, why: 'It pays a little less tax than most, it says.' } } });
  assert.match(await ok(['price', '-'], { assume: { tax: { value: 26, theirs: 'Assume it pays twenty-six in tax.' } } }), /The middle case used 24 for "tax"\. It now uses the investor's 26/);
  assert.equal((await state()).board.cases.middle.set.tax, 26);
});

test('cases and the room asked for are saved with the board and come back with it', async () => {
  const { ok, state } = box;
  const before = (await state()).board;
  await ok(['clear']);
  await ok(['load', before.id]);
  const now = await state();
  assert.deepEqual([now.board.cases, now.board.room], [before.cases, before.room]);
  assert.deepEqual(now.sumsView.room, { value: '25% or more', said: 'I only act with a quarter to spare.' });
});
