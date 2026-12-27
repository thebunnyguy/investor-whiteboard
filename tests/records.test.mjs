// The two records a board keeps besides its numbers: what management promised and what came of it,
// and what happens outside the company that it cannot decide. Run with: npm test
// Everything here is about Brightleaf Tea, the made-up company. None of it is real.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { applyPatch, planReconcile, runChecks } from '../skills/whiteboard/scripts/lib/change.mjs';
import { forcesMap, promisesMap } from '../skills/whiteboard/scripts/lib/draw.mjs';
import { FORCE_LIMITS, forceRows, planForces } from '../skills/whiteboard/scripts/lib/forces.mjs';
import { checkMap, checkSources, hostType, putMap, putSources } from '../skills/whiteboard/scripts/lib/model.mjs';
import { PROMISE_LIMITS, planPromises, promiseMoved, promiseMoves, promiseRows, tally } from '../skills/whiteboard/scripts/lib/promises.mjs';
import { ADVICE, brightleaf, copy, example, point, putNumbers, sample, sandbox, toolCheck, wordsOf, yearly } from './brightleaf.mjs';

const TODAY = new Date('2026-12-22T12:00:00');
const has = (texts, expected) => assert.ok(texts.some((t) => expected.test(t)), `expected ${expected}, got: ${texts.join(' / ') || 'nothing'}`);

/** One promise with everything it needs, and whatever a test wants to change about it. */
const promise = (extra = {}) => ({ label: 'New packing plant running', what: 'Have the new packing plant working and shipping.', who: 'the chief executive', said: '2024-05-20', by: '2025-12', quote: 'The plant will be shipping by December next year.', source: ['call24'], ...extra });
const planned = (input, board = brightleaf(), today = TODAY) => planPromises(input, board, { today });
function promised(input, board = brightleaf(), today = TODAY) {
  const p = planned(input, board, today);
  assert.deepEqual(p.errors, []);
  putSources(board, input.sources);
  board.promises = p.promises;
  return board;
}
const states = (board, today = TODAY) => promiseRows(board, today).map((r) => r.state);

// ---- What management promised -------------------------------------------------------------

test('each promise is judged from the dates and the documents, in one of seven ways', () => {
  const how = (extra, today) => promiseRows(promised({ add: [promise(extra)] }), today ?? TODAY)[0];
  const outcome = (o) => ({ outcome: { on: '2026-03', result: 'the first boxes went out', source: ['call24'], ...o } });
  const kept = how(outcome({ happened: 'done', on: '2025-11' }));
  assert.deepEqual([kept.state, kept.name], ['kept', 'Kept on time']);
  const late = how(outcome({ happened: 'done' }));
  assert.equal(late.state, 'late');
  assert.match(late.text, /Done in Mar 2026, three months after the date first given: the first boxes went out\./);
  assert.equal(how(outcome({ happened: 'missed', result: 'only half of it was built' })).state, 'missed');
  assert.equal(how(outcome({ happened: 'dropped', on: '2025-02', result: 'they sold the land' })).state, 'dropped');
  const moved = how({ moved: [{ to: '2027-03', said: '2025-05', why: 'The machines came late.', source: ['call24'] }] });
  assert.equal(moved.state, 'moved');
  assert.match(moved.text, /^First promised for Dec 2025, now for Mar 2027\. The machines came late\.$/);
  const silent = how({});
  assert.equal(silent.state, 'silent');
  assert.match(silent.text, /due by Dec 2025, 12 months ago, and nothing has been recorded/);
  const waiting = how({ by: '2027-03' });
  assert.equal(waiting.state, 'waiting');
  assert.match(waiting.text, /It is due by Mar 2027, in three months\./);
});

test('silence only counts once the results for that date have had time to come out', () => {
  const board = promised({ add: [promise()] }, brightleaf(), new Date('2025-06-10T12:00:00'));
  assert.deepEqual(states(board, new Date('2025-12-31T12:00:00')), ['waiting']);
  // For two months after the date it is neither "not due yet" nor silent: it has just fallen due.
  const fresh = promiseRows(board, new Date('2026-02-28T12:00:00'))[0];
  assert.deepEqual([fresh.state, fresh.name], ['due', 'Just fallen due']);
  assert.match(fresh.text, /It fell due in Dec 2025\. What happened may not be out yet/);
  assert.match(promisesMap(board, new Date('2026-02-28T12:00:00')).map.summary, /^Of one promise that has come due or moved, one has just fallen due, with no word yet\./, 'never "none has come due yet"');
  assert.deepEqual(states(board, new Date('2026-03-01T12:00:00')), ['silent']);
});

test('a promise about a number is settled by the numbers table, against the date first given', () => {
  const sales = (atLeast, by, extra = {}) => promise({ label: `Sales past ${atLeast} by ${by}`, what: `Take sales past Rs ${atLeast} crore.`, said: '2023-05-18', by, source: ['call23'], test: { measure: 'sales', atLeast }, ...extra });
  const row = (x) => promiseRows(promised({ add: [x] }), TODAY)[0];
  const kept = row(sales(2300, '2025-03'));
  assert.deepEqual([kept.state, kept.value], ['kept', 'Rs 2,400 crore']);
  assert.match(kept.text, /^The promise was at least Rs 2,300 crore for the year to Mar 2025\. The year to Mar 2025 came to Rs 2,400 crore\.$/);
  assert.equal(row(sales(2600, '2025-03')).state, 'missed');
  // It moved the date and then got there: kept, but late, because the first date is the one that counts.
  const late = row(sales(2300, '2024-03', { moved: [{ to: '2025-03', said: '2024-05-20', source: ['call24'] }] }));
  assert.equal(late.state, 'late');
  assert.match(late.text, /The year to Mar 2024 came to Rs 2,180 crore\. It got there in the year to Mar 2025, at Rs 2,400 crore: 12 months after the date first given\./);
  // "At most" works the other way round.
  const debt = row(promise({ label: 'Owe no more than 200', what: 'Bring what it owes under Rs 200 crore.', by: '2025-03', test: { measure: 'debt', atMost: 200 } }));
  assert.equal(debt.state, 'kept');
  // Nobody can call it done, or not done, against what the numbers table says.
  has(planned({ add: [sales(2600, '2025-03', { outcome: { happened: 'done', on: '2025-05', result: 'they said they got there', source: ['ar25'] } })] }).errors, /the numbers table already settles it as "not kept"\. The promise was at least Rs 2,600 crore for the year to Mar 2025\. The year to Mar 2025 came to Rs 2,400 crore\./);
  // With no reading for that date yet, it waits, and says what would settle it.
  const open = promised({ add: [sales(2600, '2026-03', { said: '2024-05-20' })] });
  assert.deepEqual(states(open), ['silent']);
  const wasFigures = open.figures;
  putNumbers(open, { figures: [yearly('sales', { '2026-03': 2650 })] });
  const [m] = promiseMoves(open.promises, open.promises, wasFigures, open.figures, TODAY);
  assert.deepEqual([m.was, m.now], ['silent', 'kept']);
  assert.match(promiseMoved(m), /^The promise "Sales past 2600 by 2026-03" went from date passed, no word found to kept on time\./);
});

test('what was first promised is never rewritten, and every change is kept', () => {
  const board = promised({ add: [promise()] });
  promised({ moved: [{ id: 'p1', to: '2026-09', said: '2025-05-02', why: 'The machines came late.', source: ['call24'] }] }, board);
  promised({ moved: [{ id: 'p1', to: '2027-09', said: '2026-05-02', why: 'The licence is still missing.', source: ['call24'] }] }, board);
  const p = board.promises[0];
  assert.equal(p.by, '2025-12');
  assert.deepEqual(p.moved.map((m) => m.to), ['2026-09', '2027-09']);
  assert.match(promiseRows(board, TODAY)[0].text, /First promised for Dec 2025, now for Sep 2027\. It has been pushed back twice\./);
  promised({ results: [{ id: 'p1', happened: 'done', on: '2026-11', result: 'the first boxes went out', source: ['call24'] }] }, board);
  const [r] = promiseRows(board, TODAY);
  assert.deepEqual([r.state, r.moves.length], ['late', 2]);
  assert.match(r.text, /11 months after the date first given/);
  assert.deepEqual(board.promises[0].log.map((l) => l.what), ['recorded', 'moved', 'moved', 'result']);
});

test('a promise needs a date, a document and the words used, and a slip can\'t be tidied away', () => {
  const refuses = (input, expected, board) => has(planned(input, board).errors, expected);
  refuses({ add: [promise({ by: 'soon' })] }, /A hope with no date is not a promise that can be tracked/);
  refuses({ add: [promise({ said: '2027-05-20' })] }, /which has not come yet/);
  refuses({ add: [promise({ by: '2024-01' })] }, /is before it was said/);
  refuses({ add: [promise({ source: undefined })] }, /"source" is missing: the document it was said in/);
  refuses({ add: [promise({ source: ['nowhere'] })] }, /source "nowhere" isn't on the board/);
  refuses({ add: [promise({ test: { measure: 'orders', atLeast: 5 } })] }, /"orders" is not in the numbers table/);
  refuses({ add: [promise({ by: '2025-03', test: { measure: 'sales', atLeast: 5, atMost: 9 } })] }, /needs one plain number/);
  refuses({ add: [promise({ test: { measure: 'sales', atLeast: 2600 } })] }, /2025-12 is not the end of one of those, so it could never be tested/);
  refuses({ add: [promise(), promise()] }, /already recorded/);
  refuses({ addd: [promise()] }, /"addd" is not something this takes/);
  refuses({}, /Nothing to record/);
  const board = promised({ add: [promise({ by: '2027-06' })] });
  refuses({ results: [{ id: 'p1', happened: 'missed', on: '2026-12', result: 'it is nowhere near', source: ['call24'] }] }, /is due by the end of Jun 2027, which has not passed/, board);
  refuses({ moved: [{ id: 'p1', to: '2027-01', said: '2026-05', source: ['call24'] }] }, /not later than 2027-06/, board);
  refuses({ results: [{ id: 'p9', happened: 'done', on: '2026-05', result: 'all of it done', source: ['call24'] }] }, /no promise "p9"/, board);
  refuses({ results: [{ id: 'p1', happened: 'half', on: '2026-05', result: 'some of it done', source: ['call24'] }] }, /Partly done is "missed"/, board);
  refuses({ remove: [{ id: 'p1' }] }, /One that was not kept stays on the record/, board);
  refuses({ remove: [{ id: 'p1', why: 'It was the other company that said this.' }] }, /That would leave no promises at all/, board);
  assert.deepEqual(planned({ add: [promise({ label: 'Halve the wastage', by: '2027-06' })], remove: [{ id: 'p1', why: 'It was the other company that said this.' }] }, board).errors, []);
  refuses({ add: Array.from({ length: 21 }, (_, i) => promise({ label: `Promise number ${i}` })) }, /20 at most/);
  has(planned({ add: [promise({ source: ['paper'] })] }).warnings, /rests only on news\. Look for the company's own words/);
});

/** Seven promises, one in each state, so nothing about the drawing goes untried. */
const SEVEN = [
  promise({ label: 'Open 40 tea rooms', by: '2025-03', outcome: { happened: 'missed', on: '2025-05', result: '31 of the 40 were open', source: ['ar25'] } }),
  promise({ label: 'Pay back the bank loan', by: '2025-03', outcome: { happened: 'done', on: '2025-02', result: 'the loan was paid back', source: ['ar25'] } }),
  promise({ label: 'Tea bags without plastic', by: '2025-06', outcome: { happened: 'done', on: '2026-01', result: 'every bag is now paper', source: ['ar25'] } }),
  promise({ label: 'A shop in every airport', by: '2025-09', outcome: { happened: 'dropped', on: '2025-05', result: 'the rents were too high', source: ['ar25'] } }),
  promise({ moved: [{ to: '2027-03', said: '2025-05', why: 'The machines came late.', source: ['call24'] }] }),
  promise({ label: 'Iced tea in every state', by: '2026-06' }),
  promise({ label: 'Train 2,000 growers', by: '2028-03' })
];

test('the record is counted, says when it is too small to judge by, and never says trust or distrust', () => {
  const board = promised({ add: SEVEN });
  const { map, tally: t } = promisesMap(board, TODAY);
  const { errors, warnings } = toolCheck(board, map);
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings.filter((w) => !/12 or fewer reads better/.test(w)), []);
  assert.deepEqual([t.kept, t.late, t.moved, t.silent, t.missed, t.dropped, t.waiting, t.come, t.few], [1, 1, 1, 1, 1, 1, 1, 6, false]);
  const record = map.nodes.find((n) => n.id === 'record');
  assert.deepEqual([record.value, record.sub, t.settled, t.open], ['1 of 5 kept on time', '1 more with no word yet', 5, 1], 'one whose outcome is unknown is not counted as kept or not');
  assert.match(map.summary, /^Of six promises that have come due or moved, one was kept on time, one was kept late, one was pushed back, one was not kept, one was dropped and one has passed its date with no word found\. One more is not due yet\.$/);
  assert.equal(map.nodes.filter((n) => n.kind === 'promise').length, 6, 'the map shows six; the rest are listed');
  assert.match(wordsOf(map), /of which the map shows six/);
  assert.ok(!ADVICE.test(wordsOf(map).replace(/A shop in every airport/g, '')), `reads like advice: ${wordsOf(map).match(ADVICE)}`);
  assert.ok(!/undefined|null|NaN|\.\.|\bone promises|\b1 promises/.test(wordsOf(map)), wordsOf(map).match(/.*(undefined|null|NaN|\.\.).*/)?.[0]);
  const few = promisesMap(promised({ add: SEVEN.slice(0, 2) }), TODAY);
  assert.match(few.map.nodes.find((n) => n.id === 'record').sub, /too few to judge anyone by/);
  assert.match(promisesMap(promised({ add: [SEVEN[6]] }), TODAY).map.nodes.find((n) => n.id === 'record').value, /nothing due yet/);
  assert.equal(tally([]).words, 'No promises have been recorded.');
  assert.match(promisesMap(brightleaf()).errors.join(), /No promises have been recorded yet/);
});

test('the longest words that are allowed still fit on the map, whatever became of the promise', () => {
  const long = (n) => 'The rain failed and the leaf came late. '.repeat(20).slice(0, n - 1) + 'x';
  const L = PROMISE_LIMITS;
  const words = { what: long(L.what), who: long(L.who), quote: long(L.quote) };
  const ends = ['done', 'missed', 'dropped'].map((happened) => ({ outcome: { happened, on: '2026-03', result: long(L.result), note: long(L.note), source: ['call24'] } }));
  const pushed = { moved: [{ to: '2026-10', said: '2025-05', why: long(L.why), source: ['call24'] }, { to: '2027-03', said: '2026-05', why: long(L.why), source: ['call24'] }] };
  for (const extra of [...ends, pushed, {}, { by: '2027-03' }]) {
    const board = promised({ add: Array.from({ length: 7 }, (_, i) => promise({ ...words, ...copy(extra), label: `${i}${long(L.label - 1)}` })) });
    assert.deepEqual(toolCheck(board, promisesMap(board, TODAY).map).errors, []);
  }
});

test('the checks name the promises that have gone quiet, so someone looks', () => {
  const issues = runChecks(promised({ add: SEVEN }), TODAY).issues.filter((i) => i.level === 'promise');
  assert.deepEqual(issues.map((i) => i.node), ['record', 'p6']);
  assert.match(issues[1].text, /"Iced tea in every state": It was due by Jun 2026.*Look for it in the newest results or call/);
});

// ---- What is outside its control ----------------------------------------------------------

const force = (extra = {}) => ({ kind: 'tariffs', label: 'US tax on imported tea', now: 'The United States now adds a tax of 20 in every 100 to tea packed abroad.', since: '2025-04', source: ['call24'], touches: [{ map: 'money', node: 'sales', effect: 'hurts', how: 'Its packs cost American shops more, so they order fewer.' }], ...extra });
const rupee = { kind: 'currency', label: 'A weaker rupee', now: 'The rupee has lost about four per cent against the dollar in a year.', source: ['call24'], touches: [{ map: 'money', node: 'sales', effect: 'helps', how: 'Each dollar earned abroad turns into more rupees.' }, { map: 'supply', edge: 'packmat>printers', effect: 'either', how: 'Paper bought from abroad costs more, but rivals pay the same.' }] };
const forced = (input, board = brightleaf(), today = TODAY) => {
  const p = planForces(input, board, { today });
  assert.deepEqual(p.errors, []);
  putSources(board, input.sources);
  board.forces = p.forces;
  return p;
};

test('an outside force must say what is happening, where that is known from, and exactly where it lands', () => {
  const board = brightleaf();
  const refuses = (x, expected) => has(planForces({ add: [force(x)] }, board, { today: TODAY }).errors, expected);
  const at = (t) => ({ touches: [{ map: 'money', node: 'sales', effect: 'hurts', how: 'It costs shops more, so they order fewer.', ...t }] });
  refuses({ touches: [] }, /Something that touches nothing on the board does not belong on it/);
  refuses(at({ node: 'exports' }), /there is no box "exports" on the Money flow map/);
  refuses(at({ node: undefined, edge: 'sales>leaf' }), /there is no link "sales>leaf" on the Money flow map/);
  refuses(at({ map: 'nowhere' }), /there is no "nowhere" map/);
  refuses(at({ edge: 'sales>profit' }), /name one box \("node"\) or one link/);
  refuses(at({ effect: 'bad' }), /"effect" must be one of: helps, hurts, either/);
  refuses(at({ how: 'Badly.' }), /"how" is too short/);
  refuses({ touches: [at({}).touches[0], at({}).touches[0]] }, /the same place is named twice/);
  refuses({ kind: 'weather' }, /"kind" must be one of: rates, currency, tariffs, rules, subsidies, other/);
  refuses({ source: undefined }, /"source" is missing.*or set "basis" to "unverified"/);
  refuses({ since: '2027-04' }, /which has not come yet/);
  refuses({ measure: 'repo-rate' }, /"repo-rate" is not in the numbers table/);
  has(planForces({ add: Array.from({ length: 8 }, (_, i) => force({ label: `Force number ${i}` })) }, board, { today: TODAY }).errors, /7 at most/);
  // What could not be confirmed may go up, but only marked as that.
  assert.equal(forced({ add: [force({ source: undefined, basis: 'unverified' })] }, board).forces[0].basis, 'unverified');
  // The investor's own view is theirs: a force touches the business, not the view.
  const withView = brightleaf();
  withView.views = [{ id: 'v1', map: 'thesis', col: 3, label: 'Packs matter, not cafes', said: 'I think packs matter, not cafes.', standing: 'untested', log: [] }];
  putMap(withView, copy(sample.maps.find((m) => m.id === 'thesis')));
  has(planForces({ add: [force({ touches: [{ map: 'thesis', node: 'v1', effect: 'hurts', how: 'It makes the view harder to hold.' }] })] }, withView, { today: TODAY }).errors, /the investor's own view/);
});

test('a government or central bank page is known for what it is, and still cannot back a company\'s money figure', () => {
  for (const [url, type] of [['https://www.rbi.org.in/notice', 'official'], ['https://www.dgft.gov.in/order', 'official'], ['https://www.federalreserve.gov/rate', 'official'], ['https://www.ecb.europa.eu/rate', 'official'], ['https://www.sec.gov/a-10-k', 'filing'], ['https://www.sebi.gov.in/a-filing', 'filing'], ['https://notgov.com/x', '']]) assert.equal(hostType(url), type, url);
  const notice = { id: 'notice', title: 'Notice on import taxes (sample)', url: 'https://www.dgft.gov.in/order', type: 'official', date: '2026-10-01' };
  const board = brightleaf();
  const p = planForces({ sources: [notice], add: [force({ source: ['notice'] })] }, board, { today: TODAY });
  assert.deepEqual([p.errors, p.warnings], [[], []]);
  assert.deepEqual(checkSources([{ ...notice, url: 'https://www.sebi.gov.in/order' }], []).warnings, [], "a regulator's own order may sit on the site that holds filings");
  const money = copy(sample.maps.find((m) => m.id === 'money'));
  money.sources = [notice];
  money.nodes.find((n) => n.id === 'profit').source = ['notice'];
  has(checkMap(money, { sources: board.sources }).errors, /rests only on government or regulator\. Cite the company's own filing or results/);
});

test('the map shows each force, the real boxes and links it lands on, and what they add up to', () => {
  const board = putNumbers(brightleaf(), { figures: [point('repo-rate', '2026-10-01', 6.5, '%', ['call24'], { name: 'What the central bank charges banks' })] });
  forced({ add: [force(), rupee, force({ kind: 'rates', label: 'Dearer loans', now: 'The central bank has raised its rate twice this year.', measure: 'repo-rate', touches: [{ map: 'money', node: 'c-run', effect: 'hurts', how: 'The yearly bill for its loans goes up.' }] })] }, board);
  const { map } = forcesMap(board, TODAY);
  const { errors, warnings } = toolCheck(board, map);
  assert.deepEqual([errors, warnings], [[], []]);
  const node = (id) => map.nodes.find((n) => n.id === id);
  assert.deepEqual([node('money-sales').label, node('money-sales').value, node('money-sales').see], ['Total sales', 'Rs 2,400 crore', { map: 'money', node: 'sales' }], 'one box for a place, however many forces reach it');
  assert.deepEqual(node('supply-packmat_to_printers').see, { map: 'supply', edge: 'packmat>printers' });
  assert.equal(node('f3').value, '6.5%', 'its level comes from the numbers table');
  assert.deepEqual(map.edges.filter((e) => e.to === 'money-sales').map((e) => [e.from, e.kind, e.label]), [['f1', 'threatens', 'hurts'], ['f2', 'supports', 'helps']]);
  // What is counted is pushes: one force on one place. The number of places is said separately.
  assert.deepEqual([node('sum').value, node('sum').sub], ['2 hurt, 1 helps', 'and 1 either way, on three places']);
  assert.match(map.summary, /^Three things outside its control make four pushes on three places on this board: two hurt, one helps and one could go either way\./);
  // One that could not be confirmed is said to be so wherever the forces are summed up, not only on its own box.
  const unsure = brightleaf();
  forced({ add: [force(), { ...rupee, source: undefined, basis: 'unverified' }] }, unsure);
  const doubted = forcesMap(unsure, TODAY).map;
  assert.match(doubted.summary, /One of these is not confirmed\./);
  assert.match(doubted.nodes.find((n) => n.id === 'sum').detail, /One of these is not confirmed\./);
  assert.ok(!ADVICE.test(wordsOf(map)), `reads like advice: ${wordsOf(map).match(ADVICE)}`);
  assert.ok(!/undefined|null|NaN|\.\./.test(wordsOf(map)));
});

test('as many forces and places as are allowed still fit on one map, and none is left hanging', () => {
  const board = brightleaf();
  const spots = board.maps.flatMap((m) => m.nodes.map((n) => ({ map: m.id, node: n.id })));
  const seven = (each) => ({ add: Array.from({ length: 7 }, (_, i) => force({ label: `Force number ${i}`, touches: Array.from({ length: each(i) }, (_x, j) => ({ ...spots[(i * 6 + j) % spots.length], effect: ['hurts', 'helps', 'either'][j % 3], how: 'It changes what this part of the business costs.' })) })) });
  // Seven forces and 18 places touched in all is the most the record takes, by whichever route it comes.
  has(planForces(seven(() => 6), board, { today: TODAY }).errors, /42 pushes in all \(one force on one place\), and 18 is as many as are kept/);
  has(planForces(seven((i) => (i < 5 ? 3 : 2)), board, { today: TODAY }).errors, /19 pushes in all/);
  forced(seven((i) => (i < 4 ? 3 : 2)), board);
  const { map } = forcesMap(board, TODAY);
  assert.deepEqual(toolCheck(board, map).errors, []);
  assert.equal(map.nodes.length, 16);
  for (let i = 1; i <= 7; i++) assert.ok(map.edges.some((e) => e.from === `f${i}`), `f${i} touches something on the map`);
  assert.match(map.nodes.find((n) => n.id === 'sum').detail, /There was no room for 10 more places/);
});

test('the longest words that are allowed for a force still fit on its map', () => {
  const long = (n) => 'The tax went up and the ships came late. '.repeat(20).slice(0, n - 1) + 'x';
  const board = brightleaf();
  const F = FORCE_LIMITS;
  forced({ add: Array.from({ length: F.links / 3 }, (_, i) => force({ kind: ['subsidies', 'tariffs', 'other'][i % 3], label: `${i}${long(F.label - 1)}`, now: long(F.now), touches: ['r-packs>sales', 'sales>c-tea', 'sales>profit'].map((edge) => ({ map: 'money', edge, effect: ['hurts', 'helps', 'either'][i % 3], how: long(F.how) })) })) }, board);
  assert.deepEqual(toolCheck(board, forcesMap(board, TODAY).map).errors, []);
});

test('new words, new places and an ending are news; a better source for the same words is not', () => {
  const board = brightleaf();
  assert.deepEqual(forced({ add: [force(), rupee] }, board).moves.map((m) => m.what), ['new', 'new']);
  assert.deepEqual(forced({ update: [{ id: 'f1', source: ['ar25'] }] }, board).moves, []);
  const words = forced({ update: [{ id: 'f1', now: 'The tax was cut to 10 in every 100 in October.', source: ['ar25'] }] }, board).moves;
  assert.deepEqual(words.map((m) => [m.id, m.what]), [['f1', 'changed']]);
  assert.match(forceRows(board, TODAY)[0].before[0].text, /tax of 20 in every 100/);
  has(planForces({ update: [{ id: 'f1', now: 'The tax has been dropped altogether.' }] }, board, { today: TODAY }).errors, /"source" is missing/);
  const places = forced({ update: [{ id: 'f1', touches: [{ map: 'money', node: 'profit', effect: 'hurts', how: 'It gives up some profit to keep the shelf price.' }] }] }, board).moves;
  assert.match(places[0].text, /^It now touches: .+ \(hurts\)\.$/);
  assert.deepEqual(forced({ remove: [{ id: 'f1', why: 'The tax was dropped in November.' }] }, board).moves.map((m) => m.what), ['gone']);
  has(planForces({ remove: [{ id: 'f2', why: 'The rupee is back where it was.' }] }, board, { today: TODAY }).errors, /That would leave no outside forces at all/);
  assert.equal(forced({ add: [force()] }, board).added[0], 'f3', 'an id is never used twice');
});

test('the checks say when a force points at something that is gone, and when it needs another look', () => {
  const board = brightleaf();
  forced({ add: [rupee] }, board);
  const issues = (today) => runChecks(board, new Date(today)).issues.filter((i) => i.map === 'forces').map((i) => `${i.level}: ${i.text}`);
  assert.deepEqual(issues('2024-08-01T12:00:00'), []);
  assert.match(issues('2026-12-22T12:00:00').join(), /^old: .*A weaker rupee/);
  const supply = board.maps.find((m) => m.id === 'supply');
  const cut = applyPatch(supply, { edges: { remove: ['packmat>printers'] } });
  assert.deepEqual(cut.errors, []);
  putMap(board, cut.map, { exactEdges: true });
  assert.match(issues('2024-08-01T12:00:00').join(), /force: "A weaker rupee" points at a link that is no longer on the Supply chain map/);
  const rows = forceRows(board, TODAY);
  assert.deepEqual(rows[0].touches.map((t) => t.gone), [false, true]);
  assert.ok(!forcesMap(board, TODAY).map.nodes.some((n) => n.id === 'supply-packmat-printers'));
});

test('the examples in the format guide work as written, one after the other', () => {
  // Promises: the first example on a board that has never heard of its documents, then the second, by the ids the first one gave.
  const board = brightleaf();
  board.sources = board.sources.filter((s) => s.id !== 'call24'); // the example brings its own
  promised(example('Promises'), board);
  assert.deepEqual(board.promises.map((p) => p.id), ['p1', 'p2', 'p3', 'p4']);
  const later = planned(example('Promises', 1), board);
  assert.deepEqual([later.errors, later.warnings], [[], []]);
  putSources(board, example('Promises', 1).sources);
  board.promises = later.promises;
  assert.deepEqual(states(board), ['moved', 'silent', 'late'], 'the plant is pushed back again, the sales have no figure yet, the iced tea came late, and the fourth is off the record');
  // Outside forces, the same way.
  const first = planForces(example('Outside forces'), board, { today: TODAY });
  assert.deepEqual([first.errors, first.warnings], [[], []]);
  putSources(board, example('Outside forces').sources);
  board.forces = first.forces;
  assert.deepEqual(board.forces.map((f) => f.id), ['f1', 'f2']);
  const second = planForces(example('Outside forces', 1), board, { today: TODAY });
  assert.deepEqual([second.errors, second.warnings], [[], []]);
  assert.deepEqual(second.moves.map((m) => m.what), ['changed', 'gone']);
});

// ---- New results --------------------------------------------------------------------------

const HALF = { id: 'half26', title: 'Half-year results (sample)', url: 'https://example.com/half26', type: 'company', date: '2025-11-12' };
const results = (extra) => ({ disclosure: HALF, headline: 'Sales are still growing.', ...extra });

test('one document can settle promises, change what is outside, and move the numbers, all at once', () => {
  const board = promised({ add: [promise({ by: '2025-09' }), promise({ label: 'Sales past Rs 2,600 crore', what: 'Take sales past Rs 2,600 crore.', by: '2026-03', test: { measure: 'sales', atLeast: 2600 } })] });
  forced({ add: [force(), rupee] }, board);
  const p = planReconcile(board, results({
    numbers: [yearly('sales', { '2026-03': 2700 })].map((f) => ({ ...f, points: f.points.map(({ source, ...x }) => x) })),
    promises: { results: [{ id: 'p1', happened: 'done', on: '2025-10', result: 'the first boxes went out' }], add: [promise({ label: 'Cut advertising to 8', by: '2090-03', said: '2025-11-12', source: undefined })] },
    forces: { update: [{ id: 'f2', now: 'The rupee has lost about six per cent against the dollar in a year.' }], remove: [{ id: 'f1', why: 'The tax was dropped in October.' }] }
  }));
  assert.deepEqual(p.errors, []);
  assert.deepEqual(p.report.promises.map((m) => [m.id, m.now]), [['p1', 'late'], ['p2', 'kept']], 'one settled by its words, one by the new number');
  assert.deepEqual(p.report.newPromises.map((x) => x.label), ['Cut advertising to 8']);
  assert.deepEqual(p.report.forces.map((m) => [m.id, m.what]), [['f2', 'changed'], ['f1', 'gone']]);
  assert.deepEqual(p.promises[0].outcome.source, ['half26'], 'they rest on the new document');
  assert.deepEqual(p.forces.find((f) => f.id === 'f2').source, ['half26']);
  assert.equal(board.promises[0].outcome, null, 'planning changes nothing');
});

test('an outside force can land on a box the same document adds, and not on one it takes away', () => {
  const board = brightleaf();
  forced({ add: [rupee] }, board);
  const edits = [{ map: 'supply', nodes: { add: [{ id: 'us-shops', label: 'American shops', kind: 'customer', col: Math.max(...board.maps.find((m) => m.id === 'supply').nodes.map((n) => n.col)), detail: 'Shops in the United States that now stock its packs.' }], remove: ['estates'] }, edges: { add: [{ from: 'wh', to: 'us-shops' }] } }];
  const lands = (node) => planReconcile(board, results({ edits, forces: { add: [force({ source: undefined, touches: [{ map: 'supply', node, effect: 'hurts', how: 'Its packs cost these shops more, so they order fewer.' }] })] } }));
  assert.deepEqual(lands('us-shops').errors, []);
  has(lands('estates').errors, /forces: .*there is no box "estates" on the Supply chain map/);
});

test('a document cannot empty either record', () => {
  const board = promised({ add: [promise()] });
  forced({ add: [rupee] }, board);
  has(planReconcile(board, results({ forces: { remove: [{ id: 'f1', why: 'The rupee is back where it was.' }] } })).errors, /^forces: That would leave no outside forces at all/);
  has(planReconcile(board, results({ promises: { remove: [{ id: 'p1', why: 'It was the other company that said this.' }] } })).errors, /^promises: That would leave no promises at all/);
});

// ---- The server and the command-line tool, end to end ------------------------------------

const box = sandbox(4940);
const CALL = { id: 'call24', title: 'Results call, May 2024 (sample)', url: 'https://example.com/call24', type: 'company', date: '2024-05-20' };
before(box.start);
after(box.stop);
const mapOf = async (id) => (await box.state()).board.maps.find((m) => m.id === id);

test('promises go in through the command line, are judged there, and look at the date afresh each time', async () => {
  const { home, ok, refused, state } = box;
  assert.match(await ok(['promises']), /No promises/);
  await refused(['promises', '-'], { add: [promise({ source: ['call24'] })] }, /source "call24" isn't on the board/);
  assert.equal(await mapOf('promises'), undefined);
  const out = await ok(['promises', '-'], { sources: [CALL], add: [promise({ by: '2090-12' }), promise({ label: 'Pay back the bank loan', by: '2025-03', outcome: { happened: 'done', on: '2025-02', result: 'the loan was paid back', source: ['ar25'] } })] });
  assert.match(out, /Not due yet.*New packing plant running/s);
  assert.equal((await mapOf('promises')).tool, 'promises');
  assert.match(await ok(['promises'], undefined), /Pay back the bank loan/);
  for (const [args, input] of [[['map', '-'], { id: 'promises', title: 'Mine', nodes: [] }], [['edit', '-'], { map: 'promises', nodes: { update: [{ id: 'record', value: '9 of 9' }] } }]]) await refused(args, input, /worked out by the whiteboard itself/);
  await ok(['promises', '-'], { add: [promise({ label: 'Train 2,000 growers', by: '2091-03', source: ['call24'] })] });
  await refused(['undo', 'promises'], undefined, /cannot be put back by hand/);

  // A date can pass while the board is closed. Opened again, it says so without being asked.
  const { board } = await state();
  await ok(['clear']);
  const file = path.join(home, 'boards', `${board.id}.json`);
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  saved.promises[0].by = '2024-12';
  fs.writeFileSync(file, JSON.stringify(saved));
  await ok(['load', board.id]);
  assert.equal((await mapOf('promises')).nodes.find((n) => n.id === 'p1-now').kind, 'question');
  assert.ok((await state()).checks.issues.some((i) => i.level === 'promise' && i.node === 'p1'));
});

test('forces mark the boxes they touch, their map follows those boxes, and an undo steps over the echo', async () => {
  const { ok, refused, state } = box;
  assert.match(await ok(['forces']), /No outside forces/);
  await ok(['forces', '-'], { sources: [CALL], add: [force(), rupee] });
  assert.deepEqual((await state()).checks.forces.map((f) => [f.id, f.chip]), [['f1', 'Tariffs'], ['f2', 'Currency']]);
  const shown = async () => (await mapOf('forces')).nodes.find((n) => n.id === 'money-sales').value;
  assert.equal(await shown(), 'Rs 2,400 crore');
  await ok(['edit', '-'], { map: 'money', nodes: { update: [{ id: 'sales', value: 'Rs 2,500 crore', source: ['ar25'] }] } });
  assert.equal(await shown(), 'Rs 2,500 crore');
  assert.match(await ok(['undo']), /Money flow map put back/);
  assert.equal(await shown(), 'Rs 2,400 crore');
  await ok(['edit', '-'], { map: 'supply', edges: { remove: ['packmat>printers'] } });
  assert.match(await ok(['check']), /"A weaker rupee" points at a link that is no longer on the Supply chain map/);
  await ok(['forces', '-'], { update: [{ id: 'f2', touches: [rupee.touches[0]] }] });
  assert.doesNotMatch(await ok(['check']), /no longer on the Supply chain map/);
});

test('one set of new results reaches the promises, the forces and the page\'s report', async () => {
  const { ok, state } = box;
  const out = await ok(['reconcile', '-'], results({
    promises: { results: [{ id: 'p1', happened: 'done', on: '2025-10', result: 'the first boxes went out' }] },
    forces: { remove: [{ id: 'f1', why: 'The tax was dropped in October.' }] }
  }));
  assert.match(out, /The promise "New packing plant running" went from date passed, no word found to kept, but late/);
  assert.match(out, /An outside force that no longer matters: "US tax on imported tea"/);
  const { board, checks } = await state();
  assert.deepEqual([board.reports[0].promises.length, board.reports[0].forces.length], [1, 1]);
  assert.deepEqual(checks.forces.map((f) => f.id), ['f2']);
  assert.ok(!board.maps.find((m) => m.id === 'forces').nodes.some((n) => n.id === 'f1'));
});

test('a board from an older version opens as it was, and a map someone wrote under one of these names is kept', async () => {
  const { home, ok, state } = box;
  await ok(['clear']);
  const old = { version: 1, id: 'oldco-2025-01-01-abcd', company: { name: 'Oldco', line: 'Makes chairs.', ticker: '', exchange: '', country: '' }, sources: [{ ...sample.maps[0].sources[0] }], maps: [], createdAt: '2025-01-01T00:00:00.000Z', updatedAt: '2025-01-01T00:00:00.000Z' };
  const byHand = brightleaf().maps.find((m) => m.id === 'money');
  old.maps.push(byHand, { ...copy(byHand), id: 'forces', title: 'Outside pressures' });
  delete old.maps[1].tool;
  fs.writeFileSync(path.join(home, 'boards', `${old.id}.json`), JSON.stringify(old));
  await ok(['load', old.id]);
  assert.equal((await mapOf('forces')).title, 'Outside pressures');
  const { board } = await state();
  assert.deepEqual([board.cases, board.promises, board.forces], [{}, [], []]);
  await ok(['edit', '-'], { map: 'forces', nodes: { update: [{ id: 'profit', sub: 'what is left over' }] } });
  assert.match(await ok(['forces', '-'], { sources: [CALL], add: [force()] }), /already had a map called "forces", written by hand.*The earlier one is kept/);
  assert.equal((await mapOf('forces')).tool, 'forces');
  assert.match(await ok(['history', 'forces']), /Outside pressures|written|drawn|changed/i);
});
