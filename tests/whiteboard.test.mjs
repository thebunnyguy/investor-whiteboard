// Run with: npm test
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { buildOrder, layoutColumns, layoutHub, routeColumns, routeHub } from '../skills/whiteboard/assets/layout.js';
import { applyPatch, briefReport, describeChange, planReconcile, pushVersion, runChecks, staleText, undoTarget } from '../skills/whiteboard/scripts/lib/change.mjs';
import { BASE_MAPS, checkMap, hostType, missingForDone, newBoard, putMap, toAgentMap } from '../skills/whiteboard/scripts/lib/model.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skill = path.join(here, '..', 'skills', 'whiteboard');
const wbPath = path.join(skill, 'scripts', 'wb.mjs');
const sample = JSON.parse(fs.readFileSync(path.join(skill, 'scripts', 'sample.json'), 'utf8'));
const copy = (v) => JSON.parse(JSON.stringify(v));
const business = () => copy(sample.maps[0]);

// ---- The rules a map must pass -------------------------------------------------

test('every sample map passes the checks, in the order the six base maps are drawn', () => {
  assert.deepEqual(sample.maps.map((m) => m.id), BASE_MAPS.map((m) => m.id));
  const known = new Set();
  for (const m of sample.maps) {
    const { errors } = checkMap(m, known);
    assert.deepEqual(errors, [], `${m.id}: ${errors.join(' / ')}`);
    for (const s of m.sources || []) known.add(s.id);
  }
});

test('a map that would be unreadable or unsupported is refused, and the message says how to fix it', () => {
  const cases = [
    [(m) => { m.nodes[0].label = 'x'.repeat(60); }, /label is 60 characters/],
    [(m) => { delete m.nodes[1].col; }, /"col" must be a whole number/],
    [(m) => { m.edges[0].to = 'nowhere'; }, /not a box in this map/],
    [(m) => { m.nodes[0].kind = 'widget'; }, /"kind" must be one of/],
    [(m) => { delete m.nodes[0].source; }, /figure .* with no "source"/],
    [(m) => { m.nodes[0].source = 'missing'; }, /source "missing" isn't defined/],
    [(m) => { m.nodes[3].detail = 'Short.'; }, /"detail" is missing or too short/],
    [(m) => { m.walkthrough = m.walkthrough.slice(0, 2); }, /needs 4 to 7 steps/],
    [(m) => { m.walkthrough[0].focus = ['ghost']; }, /focus "ghost" is not a box/],
    [(m) => { m.nodes = m.nodes.filter((n) => n.kind !== 'customer'); m.edges = m.edges.filter((e) => !['homes', 'cafes'].includes(e.to)); m.walkthrough.forEach((s) => { s.focus = s.focus.filter((f) => !['homes', 'cafes'].includes(f)); if (!s.focus.length) s.focus = ['co']; }); }, /needs at least one "customer" box/],
    [(m) => { m.sources[0].url = 'javascript:alert(1)'; }, /must start with http/],
    [(m) => { m.edges = []; }, /"edges" is empty/],
    [(m) => { delete m.question; }, /"question" is missing/]
  ];
  for (const [breakIt, expected] of cases) {
    const m = business();
    breakIt(m);
    const { errors } = checkMap(m);
    assert.ok(errors.some((e) => expected.test(e)), `expected ${expected}, got: ${errors.join(' / ')}`);
  }
});

test('an estimate needs no source, and finance words are flagged unless explained', () => {
  const m = business();
  delete m.nodes[0].source;
  m.nodes[0].basis = 'estimate';
  assert.deepEqual(checkMap(m).errors, []);
  m.nodes[3].detail = 'Its EBITDA has grown steadily for five years in a row.';
  assert.ok(checkMap(m).warnings.some((w) => /"EBITDA"/.test(w)));
  m.nodes[3].detail = 'Its EBITDA (profit before interest, tax and wear and tear) has grown for five years.';
  assert.ok(!checkMap(m).warnings.some((w) => /"EBITDA"/.test(w)));
});

test('a board is done only when all six maps, a one-line description and sources are there', () => {
  const board = newBoard({ name: 'Brightleaf Tea', line: 'Sells tea.' });
  assert.equal(missingForDone(board).length, 7); // six maps and no sources
  for (const m of sample.maps) putMap(board, m);
  assert.deepEqual(missingForDone(board), []);
  assert.deepEqual(board.maps.map((m) => m.id), BASE_MAPS.map((m) => m.id));
  const bare = newBoard({ name: 'Brightleaf Tea', line: 'Sells tea.' });
  for (const m of sample.maps) { const c = copy(m); delete c.sources; c.nodes.forEach((n) => { delete n.source; if (n.value) n.basis = 'estimate'; }); putMap(bare, c); }
  assert.match(missingForDone(bare).join(' '), /No sources are recorded/);
  bare.unchecked = true;
  assert.deepEqual(missingForDone(bare), []);
});

test('redrawing a map replaces it, and base maps keep their set order whatever order they arrive in', () => {
  const board = newBoard({ name: 'Brightleaf Tea' });
  putMap(board, sample.maps[5]);
  putMap(board, sample.maps[0]);
  const again = business();
  again.summary = 'A changed summary for the same map, to check it replaces the first one.';
  assert.equal(putMap(board, again).replaced, true);
  assert.deepEqual(board.maps.map((m) => m.id), ['business', 'thesis']);
  assert.equal(board.maps[0].summary, again.summary);
});

test('a map read back from the board can be edited and sent again unchanged', () => {
  const board = newBoard({ name: 'Brightleaf Tea', line: 'Sells tea.' });
  for (const m of sample.maps) putMap(board, m);
  const printed = copy(board); // what `wb show` prints: every field, with "" or null where nothing was given
  const known = new Set(printed.sources.map((s) => s.id));
  for (const m of printed.maps) {
    const { errors } = checkMap(m, known);
    assert.deepEqual(errors, [], `${m.id}: ${errors.join(' / ')}`);
    const before = copy(m);
    putMap(board, m);
    const after = copy(board.maps.find((x) => x.id === m.id));
    assert.deepEqual({ ...after, drawnAt: 0 }, { ...before, drawnAt: 0 }, `${m.id} changed on the way round`);
  }
  const edited = printed.maps[0];
  edited.nodes[0].value = '12 of every 100'; edited.nodes[0].source = []; edited.nodes[0].basis = '';
  assert.ok(checkMap(edited, known).errors.some((e) => /with no "source"/.test(e)), 'an empty basis still needs a source for a figure');
});

test('the column names the skill recommends fit the limit the tool enforces', () => {
  const maps = fs.readFileSync(path.join(skill, 'references', 'maps.md'), 'utf8');
  const lines = [...maps.matchAll(/\*\*Columns:\*\* (.+)\./g)].map((m) => m[1]);
  assert.equal(lines.length, 5); // every base map except Competition, which is a hub
  for (const line of lines) for (const name of line.split(' → ')) assert.ok(name.length <= 30, `"${name}" is ${name.length} characters`);
});

// ---- Changing a board that is already drawn ------------------------------------------

const drawn = () => { const board = newBoard({ name: 'Brightleaf Tea', ticker: 'BLEAF', line: 'Sells tea.' }); for (const m of sample.maps) putMap(board, m); board.done = true; return board; };
const stored = (board, id) => board.maps.find((m) => m.id === id);

test('a money figure needs the company\'s own numbers, every source says what it is, and a source id is never reused', () => {
  const m = copy(sample.maps[1]);
  m.sources = [{ id: 'paper', title: 'Tea makers post record year', url: 'https://www.reuters.com/markets/tea', date: '2025-07-01' }];
  m.nodes[0].source = 'paper';
  assert.ok(checkMap(m, { sources: [{ id: 'ar25', type: 'company' }] }).errors.some((e) => /rests only on news/.test(e)));
  m.nodes[0].basis = 'estimate';
  assert.deepEqual(checkMap(m, { sources: [{ id: 'ar25', type: 'company' }] }).errors, []);

  const b = business();
  delete b.sources[0].type;
  assert.ok(checkMap(b).errors.some((e) => /"type" is missing/.test(e)), 'an unknown site must say what kind of document it is');
  assert.equal(hostType('https://www.sec.gov/Archives/edgar/data/1045810/x.htm'), 'filing');
  assert.equal(hostType('https://www.screener.in/company/TCS/consolidated/'), 'data');
  assert.equal(hostType('https://www.bseindia.com/x'), 'exchange');
  assert.equal(hostType('https://economictimes.indiatimes.com/x'), 'news');

  const board = drawn();
  const again = business();
  again.sources = [{ id: 'ar25', title: 'Annual report 2026', url: 'https://example.com/brightleaf-annual-report-2026', type: 'company', date: '2026-06-30' }];
  assert.ok(checkMap(again, { sources: board.sources }).errors.some((e) => /already means/.test(e)), 'reusing an id would silently repoint every old citation');
});

test('an edit changes only what it names, and the words about a figure must change with the figure', () => {
  const board = drawn();
  const before = copy(stored(board, 'supply'));
  const { map, errors } = applyPatch(stored(board, 'supply'), {
    nodes: { add: [{ id: 'coop', label: 'Grower co-operatives', kind: 'supplier', col: 1, basis: 'unverified', detail: 'Said to supply a small share of leaf. No document confirms it.' }], update: [{ id: 'wh', sub: 'Six regional warehouses' }] },
    edges: { add: [{ from: 'leaf', to: 'coop', label: 'bought from', basis: 'unverified' }] }
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(checkMap(map, { sources: board.sources }).errors, []);
  const { diff, map: after } = putMap(board, map, { exactEdges: true });
  assert.deepEqual(diff.nodes.added, ['coop']);
  assert.deepEqual(diff.nodes.changed.map((c) => c.id), ['wh']);
  assert.deepEqual(diff.edges.added, ['leaf>coop']);
  for (const n of before.nodes) if (n.id !== 'wh') assert.deepEqual(after.nodes.find((x) => x.id === n.id), n, `${n.id} was not named and must not change`);
  assert.equal(describeChange(diff, after).line, 'Supply chain map updated: one new box, one new link and one box changed. Two of them are not confirmed. The earlier version is kept.');
  assert.deepEqual(after.changed.nodes, { coop: 'new', wh: 'changed' });

  // Removing a box takes its links and its place in the walk-through with it.
  const gone = applyPatch(stored(board, 'supply'), { nodes: { remove: ['coop'] } });
  assert.ok(!gone.map.edges.some((e) => e.to === 'coop'));
  assert.ok(applyPatch(stored(board, 'supply'), { nodes: { update: [{ id: 'ghost', label: 'x' }] } }).errors[0].includes('no box "ghost"'));

  // The Money map's walk-through says "58"; changing the box without the words is refused.
  const money = stored(board, 'money');
  const text = money.walkthrough.find((s) => s.text.includes('58'));
  assert.ok(text, 'the sample walk-through mentions the cost figure');
  const half = applyPatch(money, { nodes: { update: [{ id: 'c-tea', value: '61 of every 100' }] } }).map;
  const stale = staleText(money, half);
  assert.ok(stale.errors.some((e) => /still says "58 of every 100"/.test(e)), 'old wording left behind is caught');

  // Honest wording is not refused: a longer figure that merely contains the old one, and a
  // sentence that names the old figure on purpose next to the new one.
  const was = { nodes: [{ id: 'ads', label: 'Advertising', value: '7 of every 100' }, { id: 'kept', label: 'Kept', value: '75 of every 100' }], summary: 'Premium packs are 17 of every 100.', walkthrough: [{ text: 'It keeps 75 of every 100 after costs.', focus: ['kept'] }] };
  const now = (changes) => staleText(was, { ...was, ...changes });
  assert.deepEqual(now({ nodes: [{ ...was.nodes[0], value: '9 of every 100' }, was.nodes[1]] }).errors, [], '"7 of every 100" is not inside "17 of every 100"');
  assert.deepEqual(now({ nodes: [was.nodes[0], { ...was.nodes[1], value: '72 of every 100' }], walkthrough: [{ text: 'It now keeps 72 of every 100, down from 75 of every 100.', focus: ['kept'] }] }).errors, []);
  assert.equal(now({ nodes: [was.nodes[0], { ...was.nodes[1], value: '72 of every 100' }] }).errors.length, 1);
});

test('a box keeps its place only while it still belongs there', () => {
  const board = drawn();
  const supply = stored(board, 'supply');
  supply.pos = Object.fromEntries(supply.nodes.map((n, i) => [n.id, { x: n.col * 408, y: i * 100 }]));
  const kept = copy(supply.pos);
  // An ordinary edit: every box that is still where it belongs keeps its place.
  putMap(board, applyPatch(stored(board, 'supply'), { nodes: { update: [{ id: 'wh', sub: 'Six of them' }] } }).map, { exactEdges: true });
  assert.deepEqual(stored(board, 'supply').pos, kept);
  // A box moved to another column must not stay under its old heading.
  putMap(board, applyPatch(stored(board, 'supply'), { nodes: { update: [{ id: 'printers', col: 2 }] } }).map, { exactEdges: true });
  assert.equal(stored(board, 'supply').pos.printers, undefined);
  assert.deepEqual(stored(board, 'supply').pos.leaf, kept.leaf);
  // A new column changes the shape of the whole map, so all of it is laid out again.
  const wider = applyPatch(stored(board, 'supply'), { columns: ['What it needs', 'Who supplies it', 'Inside the company', 'On the way to buyers', 'Who ends up with it'], nodes: { add: [{ id: 'drinkers', label: 'Tea drinkers', kind: 'customer', col: 4, detail: 'The households and cafes that finally brew the tea.' }] }, edges: { add: [{ from: 'shops', to: 'drinkers' }] } }).map;
  assert.deepEqual(checkMap(wider, { sources: board.sources }).errors, []);
  putMap(board, wider, { exactEdges: true });
  assert.deepEqual(stored(board, 'supply').pos, {});
});

test('every change keeps the version it replaced, and undo walks back one change at a time', () => {
  const versions = [];
  const v = (label) => pushVersion(versions, { mapId: 'supply', action: 'edit', summary: label, map: { id: 'supply', title: 'Supply chain', label } });
  v('first'); v('second'); v('third');
  let t = undoTarget(versions, 'supply');
  assert.equal(t.target.map.label, 'second');
  pushVersion(versions, { mapId: 'supply', action: 'undo', map: t.target.map, ref: t.target.ref });
  t = undoTarget(versions, 'supply');
  assert.equal(t.target.map.label, 'first', 'a second undo goes further back, not forward again');
  pushVersion(versions, { mapId: 'supply', action: 'undo', map: t.target.map, ref: t.target.ref });
  assert.match(undoTarget(versions, 'supply').error, /no earlier version/);
  assert.equal(versions.length, 5, 'undoing never deletes anything');
  assert.match(undoTarget(versions, 'money').error, /nothing to undo/);
});

test('boxes that were placed before stay exactly where they were when a map is edited', () => {
  const nodes = [{ id: 'a', col: 0, h: 80 }, { id: 'b', col: 1, h: 80 }, { id: 'c', col: 1, h: 96 }, { id: 'd', col: 2, h: 80 }];
  const edges = [{ from: 'a', to: 'b' }, { from: 'a', to: 'c' }, { from: 'b', to: 'd' }, { from: 'c', to: 'd' }];
  const first = layoutColumns(nodes, edges, ['A', 'B', 'C']);
  const keep = Object.fromEntries(Object.entries(first.pos).map(([id, p]) => [id, { x: p.x, y: p.y }]));
  const more = [...nodes, { id: 'e', col: 1, h: 80 }, { id: 'f', col: 2, h: 110 }];
  const moreEdges = [...edges, { from: 'a', to: 'e' }, { from: 'e', to: 'f' }];
  const second = layoutColumns(more, moreEdges, ['A', 'B', 'C'], keep);
  for (const id of ['a', 'b', 'c', 'd']) assert.deepEqual({ x: second.pos[id].x, y: second.pos[id].y }, keep[id], `${id} moved`);
  const boxes = Object.values(second.pos);
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const [p, q] = [boxes[i], boxes[j]];
    assert.ok(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y, 'a new box landed on top of another');
  }
  assert.ok(layoutColumns(more, moreEdges, ['A', 'B', 'C']).pos.a.y !== keep.a.y, 'without the kept positions this layout would have moved box a (so the test means something)');
});

test('the checks catch figures that disagree, money that does not add up, and what is not confirmed', () => {
  const board = drawn();
  let c = runChecks(board, new Date('2025-09-01'));
  assert.ok(c.issues.some((i) => i.level === 'gap' && /has nothing for it or against it/.test(i.text)), 'a thesis point with no evidence either way is flagged');
  assert.ok(!c.issues.some((i) => i.level === 'conflict' || i.level === 'sum'));
  assert.equal(c.asOf, '2025-06-30');

  // The same figure, by the same name, on two maps with two different values.
  const supply = applyPatch(stored(board, 'supply'), { nodes: { add: [{ id: 'cost', label: 'Tea and packing', kind: 'input', col: 0, value: '55 of every 100', source: 'ar25', detail: 'What it pays for leaf and for packing it, as a share of sales.' }] }, edges: { add: [{ from: 'cost', to: 'auction' }] } }).map;
  putMap(board, supply, { exactEdges: true });
  const money = applyPatch(stored(board, 'money'), { nodes: { update: [{ id: 'c-tea', label: 'Tea and packing' }] }, edges: { update: [{ from: 'sales', to: 'c-ads', weight: 19 }, { from: 'sales', to: 'c-run', basis: 'unverified' }] } }).map;
  putMap(board, money, { exactEdges: true });
  c = runChecks(board, new Date('2027-06-01'));
  assert.ok(c.issues.some((i) => i.level === 'conflict' && /55 of every 100/.test(i.text) && /58 of every 100/.test(i.text)));
  assert.ok(c.issues.some((i) => i.level === 'sum' && /adds up to 110/.test(i.text)));
  assert.ok(c.issues.some((i) => i.level === 'old'), 'facts resting on a two-year-old document are flagged');
  // A loss-making company spends more than 100 of every 100. That is a loss, not a mistake.
  const losing = drawn();
  const lm = applyPatch(stored(losing, 'money'), { nodes: { remove: ['profit', 'div'] }, edges: { update: [{ from: 'sales', to: 'c-tea', weight: 80 }] }, walkthrough: stored(losing, 'money').walkthrough.slice(0, 4).map((st) => ({ ...st, focus: st.focus.filter((f) => !['profit', 'div'].includes(f)).concat('sales') })) }).map;
  putMap(losing, lm, { exactEdges: true });
  assert.ok(!runChecks(losing).issues.some((i) => i.level === 'sum'), 'costs of 110 with no profit drawn is a loss, and is not flagged');
  assert.equal(c.counts.unverified, 1);
});

test('the investor\'s own view is its own box: no map, edit, undo or reconciliation can reword or drop it', () => {
  const board = drawn();
  const view = { id: 'v1', said: 'I think margins will shrink because supermarkets will push their own tea.', label: 'Margins will shrink', map: 'thesis', col: 0, date: '2026-01-05', standing: 'untested', note: '', withdrawn: false, log: [] };
  board.views.push(view);
  putMap(board, toAgentMap(stored(board, 'thesis')), { exactEdges: true });
  const box = () => stored(board, 'thesis').nodes.find((n) => n.id === 'v1');
  assert.equal(box().kind, 'yours');
  assert.equal(box().detail, view.said);

  // A whole new Thesis map that leaves the view out, or rewrites it, still ends up with it as stated.
  const fresh = copy(sample.maps[5]);
  fresh.sources = [];
  fresh.nodes.push({ id: 'v1', kind: 'yours', label: 'Margins will hold', detail: 'The assistant thinks margins are fine.', col: 0 });
  const ctx = { sources: board.sources, views: ['v1'] };
  assert.deepEqual(checkMap(fresh, ctx).errors, []);
  putMap(board, fresh);
  assert.equal(box().label, 'Margins will shrink');
  assert.equal(box().detail, view.said);
  assert.ok(checkMap({ ...copy(sample.maps[5]), nodes: [...copy(sample.maps[5]).nodes, { id: 'mine', kind: 'yours', label: 'x', detail: 'A view the assistant made up for the investor.', col: 0 }] }, ctx).errors.some((e) => /only they can state one/.test(e)));

  // Evidence can be linked to it; the edit commands cannot touch it.
  const linked = applyPatch(stored(board, 'thesis'), { edges: { add: [{ from: 'r-own', to: 'v1', kind: 'supports' }] } }, new Set(['v1']));
  assert.deepEqual(linked.errors, []);
  assert.deepEqual(checkMap(linked.map, ctx).errors, []);
  putMap(board, linked.map, { exactEdges: true });
  assert.ok(stored(board, 'thesis').edges.some((e) => e.id === 'r-own>v1'));
  const attack = applyPatch(stored(board, 'thesis'), { nodes: { remove: ['v1'], update: [{ id: 'v1', label: 'Margins will hold' }] } }, new Set(['v1']));
  assert.equal(attack.errors.length, 2);
  // A full redraw keeps the links made to the view.
  putMap(board, fresh);
  assert.ok(stored(board, 'thesis').edges.some((e) => e.id === 'r-own>v1'));

  // New documents: the view must be addressed, and is never edited.
  const doc = { disclosure: { id: 'q1fy27', title: 'First-quarter results', publisher: 'Brightleaf Tea', date: '2026-08-01', url: 'https://example.com/q1', type: 'company' }, headline: 'Profit held at 12 of every 100.', confirmed: ['money/profit'] };
  assert.ok(planReconcile(board, doc).errors.some((e) => /investor's own view "Margins will shrink"/.test(e)));
  assert.ok(planReconcile(board, { ...doc, changes: [{ map: 'thesis', node: 'v1', value: 'x', why: 'model disagrees' }] }).errors.some((e) => /investor's own view/.test(e)));
  const plan = planReconcile(board, { ...doc, views: [{ id: 'v1', standing: 'contradicted', note: 'Profit stayed at 12 of every 100 this quarter, so no squeeze shows yet.' }] });
  assert.deepEqual(plan.errors, []);
  assert.equal(plan.report.views[0].standing, 'contradicted');
  assert.equal(view.said, 'I think margins will shrink because supermarkets will push their own tea.');
  assert.match(briefReport(plan.report).join('\n'), /Your view "Margins will shrink" stands as you said it/);
});

test('a new document updates what it changes, keeps what each figure said before, and reports only what is materially different', () => {
  const board = drawn();
  const doc = {
    disclosure: { id: 'ar26', title: 'Annual report 2026', publisher: 'Brightleaf Tea', date: '2026-06-30', url: 'https://example.com/brightleaf-annual-report-2026', type: 'company' },
    headline: 'Tea got dearer: buying and packing it now takes 64 of every 100 rupees, and profit fell to 7.',
    changes: [
      { map: 'money', node: 'c-tea', value: '64 of every 100', why: 'Leaf prices rose and were not passed on.' },
      { map: 'money', node: 'profit', value: '7 of every 100', why: 'What is left nearly halved.', material: true },
      { map: 'money', node: 'c-ads', value: '9.2 of every 100', why: 'Barely moved.' }
    ],
    confirmed: ['money/r-packs'],
    edits: [{ map: 'money', summary: 'About 64 goes on buying tea and packing. After running costs and advertising, roughly 7 is left as profit before tax.', edges: { update: [{ from: 'sales', to: 'c-tea', weight: 64 }, { from: 'sales', to: 'profit', weight: 7 }, { from: 'sales', to: 'c-run', weight: 20 }] } }]
  };
  const blocked = planReconcile(board, doc);
  assert.ok(blocked.errors.some((e) => /walk-through step 2 still says "58 of every 100"/.test(e)), 'a box cannot say 64 while the sentence beside it says 58');
  const money = stored(board, 'money');
  const steps = money.walkthrough.map((s, i) => ({ step: i + 1, text: s.text.replace(/58/g, '64').replace(/\b12\b/g, '7') }));
  doc.edits[0].steps = steps;
  const plan = planReconcile(board, doc);
  assert.deepEqual(plan.errors, [], plan.errors.join(' / '));
  assert.deepEqual(plan.report.material.map((c) => c.node).sort(), ['c-tea', 'profit'], 'a move of a tenth or more is material even when nobody flags it');
  assert.deepEqual(plan.report.minor.map((c) => c.node), ['c-ads']);
  assert.equal(plan.report.confirmed, 1);
  assert.ok(plan.report.notChecked.some((x) => x.node === 'r-premium'), 'figures nobody looked at are named, not passed off as fresh');
  assert.equal(stored(board, 'money').nodes.find((n) => n.id === 'c-tea').value, '58 of every 100', 'planning must not touch the board');
  putMap(board, plan.plans[0].map, { exactEdges: true });
  const tea = stored(board, 'money').nodes.find((n) => n.id === 'c-tea');
  assert.equal(tea.value, '64 of every 100');
  assert.deepEqual(tea.source, ['ar26']);
  assert.equal(tea.was.value, '58 of every 100');
  assert.deepEqual(tea.was.source, ['ar25']);
  const lines = briefReport(plan.report).join('\n');
  assert.match(lines, /58 of every 100 to 64 of every 100/);
  assert.match(lines, /one smaller change, one figure confirmed unchanged/i);

  // Nothing is applied when any part is wrong.
  assert.ok(planReconcile(board, { ...doc, changes: [{ map: 'money', node: 'nope', value: '1', why: 'x' }] }).errors.length > 0);
  assert.ok(planReconcile(board, { ...doc, headline: '' }).errors.some((e) => /"headline" is missing/.test(e)));
});

// ---- Where boxes go and how links travel -------------------------------------------

const sized = (m) => m.nodes.map((n, i) => ({ ...n, h: 80 + (i % 3) * 22 }));
const withIds = (m) => m.edges.map((e) => ({ ...e, id: `${e.from}>${e.to}` }));
const hits = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test('no two boxes overlap, every link has a path, and each box and link is drawn exactly once', () => {
  for (const m of sample.maps) {
    const nodes = sized(m);
    const edges = withIds(m);
    const lay = m.layout === 'hub' ? layoutHub(nodes) : layoutColumns(nodes, edges, m.columns);
    const boxes = Object.values(lay.pos);
    assert.equal(boxes.length, nodes.length);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) assert.ok(!hits(boxes[i], boxes[j]), `${m.id}: boxes overlap`);
    const routes = m.layout === 'hub' ? routeHub(lay.pos, edges) : routeColumns(lay.pos, edges);
    for (const e of edges) { assert.match(routes[e.id].d, /^M[-\d.]+ [-\d.]+C/); assert.ok(Number.isFinite(routes[e.id].mid.x)); }
    const steps = buildOrder(nodes, edges, lay.pos);
    assert.equal(steps.filter((s) => s.node).length, nodes.length);
    assert.equal(steps.filter((s) => s.edge).length, edges.length);
    // A link is only drawn once both of its boxes are on the board.
    const shown = new Set();
    for (const s of steps) { if (s.node) shown.add(s.node); else { const e = edges.find((x) => x.id === s.edge); assert.ok(shown.has(e.from) && shown.has(e.to)); } }
  }
});

test('a link that skips a column goes through free space, not behind the boxes in between', () => {
  const m = sample.maps[1]; // money flow: sales -> profit skips the column of costs
  const nodes = sized(m);
  const edges = withIds(m);
  const { pos } = layoutColumns(nodes, edges, m.columns);
  const route = routeColumns(pos, edges)['sales>profit'];
  const flat = route.d.match(/C[-\d. ]+ ([-\d.]+) ([-\d.]+)L([-\d.]+) ([-\d.]+)/);
  assert.ok(flat, 'the path has a straight run through the skipped column');
  const y = Number(flat[2]);
  const middle = Object.values(pos).filter((b) => b.x > pos.sales.x && b.x < pos.profit.x);
  assert.ok(middle.length >= 3);
  for (const b of middle) assert.ok(y < b.y || y > b.y + b.h, 'the straight run clears every box in the column');
});

test('in a hub map the company is in the middle and nothing sits on top of it', () => {
  const m = sample.maps[4];
  const { pos, labels } = layoutHub(sized(m));
  const hub = pos.co;
  assert.ok(Math.abs(hub.x + hub.w / 2) < 1 && Math.abs(hub.y + hub.h / 2) < 1);
  assert.deepEqual(labels.map((l) => l.text).sort(), ['Direct rivals', 'New challengers', 'Other ways to do the job', 'What protects it']);
});

// ---- The server and the command-line tool, end to end ------------------------------

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'whiteboard-test-'));
const env = { ...process.env, WHITEBOARD_HOME: home, WHITEBOARD_PORT: '4790', WHITEBOARD_NO_BROWSER: '1', WHITEBOARD_AGENT: 'codex' };
const run = promisify(execFile);
const wb = async (args, input) => {
  const child = run(process.execPath, [wbPath, ...args], { env });
  if (input !== undefined) { child.child.stdin.end(input); }
  try { const r = await child; return { code: 0, out: r.stdout, err: r.stderr }; } catch (e) { return { code: e.code, out: e.stdout, err: e.stderr }; }
};
let base = '';
let token = '';

before(async () => {
  const r = await wb(['open']);
  assert.equal(r.code, 0, r.err);
  const info = JSON.parse(fs.readFileSync(path.join(home, 'server.json'), 'utf8'));
  base = `http://127.0.0.1:${info.port}`;
  token = info.token;
});
after(async () => { await wb(['stop']); fs.rmSync(home, { recursive: true, force: true }); });

test('the server starts with clean white space and names the assistant that connected', async () => {
  const s = await (await fetch(`${base}/api/state`)).json();
  assert.equal(s.board, null);
  assert.equal(s.agentName, 'Codex');
  const page = await fetch(`${base}/`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-security-policy'), /script-src 'self'/);
});

test('only the command-line tool can change the board', async () => {
  const post = (headers, host) => fetch(`${base}/api/cmd`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers, ...(host ? { host } : {}) }, body: JSON.stringify({ cmd: 'new', name: 'Intruder' }) });
  assert.equal((await post({})).status, 403); // no token
  assert.equal((await post({ 'x-whiteboard-token': 'wrong' })).status, 403);
  assert.equal((await post({ 'x-whiteboard-token': token, origin: 'https://evil.example' })).status, 403); // a web page
  const s = await (await fetch(`${base}/api/state`)).json();
  assert.equal(s.board, null);
});

test('a company is drawn map by map, pages hear about each one, and a late page gets the whole board', async () => {
  const events = [];
  const stream = await fetch(`${base}/api/events`);
  const reader = stream.body.getReader();
  const decoder = new TextDecoder();
  (async () => { for (;;) { const { value, done } = await reader.read(); if (done) return; for (const m of decoder.decode(value).matchAll(/event: (\w+)/g)) events.push(m[1]); } })().catch(() => {});

  const c = sample.company;
  assert.equal((await wb(['new', c.name, '--ticker', c.ticker, '--line', c.line])).code, 0);
  assert.equal((await wb(['say', 'Reading the annual report'])).code, 0);

  const bad = business();
  bad.edges[0].to = 'nowhere';
  const refused = await wb(['map', '-'], JSON.stringify(bad));
  assert.equal(refused.code, 1);
  assert.match(refused.err, /Not done\. Fix these/);
  assert.match(refused.err, /not a box in this map/);
  assert.equal((await wb(['map', '-'], '{ not json')).code, 1);

  const early = await wb(['done']);
  assert.equal(early.code, 1);
  assert.match(early.err, /Money flow map .* hasn't been drawn/);

  for (const m of sample.maps) { const r = await wb(['map', '-'], JSON.stringify(m)); assert.equal(r.code, 0, r.err); }
  assert.equal((await wb(['follow', ...sample.followUps])).code, 0);
  const done = await wb(['done', '--note', 'test run']);
  assert.equal(done.code, 0, done.err);

  const s = await (await fetch(`${base}/api/state`)).json();
  assert.equal(s.board.done, true);
  assert.deepEqual(s.board.maps.map((m) => m.id), BASE_MAPS.map((m) => m.id));
  assert.equal(s.board.followUps.length, 3);
  await new Promise((r) => setTimeout(r, 150));
  await reader.cancel();
  assert.equal(events.filter((e) => e === 'map').length, 6);
  assert.ok(events.includes('board') && events.includes('status') && events.includes('done'));

  const history = fs.readFileSync(path.join(home, 'history.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(history.length, 1);
  assert.equal(history[0].company, 'Brightleaf Tea');
  assert.equal(history[0].agent, 'codex');
  assert.ok(fs.existsSync(path.join(home, 'boards', `${s.board.id}.json`)));
});

test('memory is kept between sessions and a saved board can be put back', async () => {
  assert.equal((await wb(['remember', 'Explain in easy words, flowcharts first', '--explain'])).code, 0);
  const mem = await wb(['memory']);
  assert.match(mem.out, /## How to explain\n- Explain in easy words, flowcharts first \(\d{4}-\d\d-\d\d\)/);
  assert.match(mem.out, /Brightleaf Tea \(BLEAF\), board brightleaf-tea-/);
  const id = (await (await fetch(`${base}/api/state`)).json()).board.id;
  assert.equal((await wb(['clear'])).code, 0);
  assert.equal((await (await fetch(`${base}/api/state`)).json()).board, null);
  assert.match((await wb(['boards'])).out, new RegExp(id));
  assert.equal((await wb(['load', id])).code, 0);
  assert.equal((await (await fetch(`${base}/api/state`)).json()).board.id, id);
});

test('the page can ask a question but never draw; the assistant hears it, answers, and the answer is pinned to the board', async () => {
  const state = await (await fetch(`${base}/api/state`)).json();
  const page = (body, headers = {}) => fetch(`${base}/api/page`, { method: 'POST', headers: { 'content-type': 'application/json', origin: base, 'x-whiteboard-page': state.page, ...headers }, body: JSON.stringify(body) });
  assert.equal((await page({ op: 'ask', text: 'Why?' }, { 'x-whiteboard-page': 'wrong' })).status, 403);
  assert.equal((await page({ op: 'ask', text: 'Why?' }, { origin: 'https://evil.example' })).status, 403, 'another site cannot ask in the investor\'s name');
  assert.equal((await page({ op: 'map', map: business() })).status, 400, 'the page has no way to write a map');
  assert.equal((await fetch(`${base}/api/cmd`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-whiteboard-token': state.page }, body: JSON.stringify({ cmd: 'clear' }) })).status, 403, 'the page token is not the tool token');

  const quiet = await wb(['wait', '--for', '5']);
  assert.match(quiet.out, /No question from the board/);
  const waiting = wb(['wait', '--for', '30']);
  await new Promise((r) => setTimeout(r, 600));
  assert.equal((await (await fetch(`${base}/api/health`)).json()).listening, true, 'the page can tell an assistant is listening');
  const sent = await (await page({ op: 'ask', text: 'why does most of the leaf come from one auction?', map: 'supply', node: 'auction' })).json();
  assert.equal(sent.ok, true);
  const heard = await waiting;
  assert.match(heard.out, /Question q1 from the board \(Brightleaf Tea, Supply chain map\)/);
  assert.match(heard.out, /"why does most of the leaf come from one auction\?"/);
  assert.match(heard.out, /Asked about the box/);

  const tooLong = await wb(['answer', '-'], JSON.stringify({ text: 'x'.repeat(900) }));
  assert.equal(tooLong.code, 1);
  const answered = await wb(['answer', '-'], JSON.stringify({ text: 'Most good leaf in that region is sold through one auction house, so Brightleaf buys where the tea is.', example: 'Like a town with one wholesale vegetable market: every shop buys there, whatever it thinks of the prices.', points: ['About 60 of every 100 kilos come from it'] }));
  assert.equal(answered.code, 0, answered.err);
  const s = await (await fetch(`${base}/api/state`)).json();
  const note = s.board.maps.find((m) => m.id === 'supply').notes[0];
  assert.deepEqual(note.about, { node: 'auction' });
  assert.match(note.example, /wholesale vegetable market/);
  assert.equal(s.board.chat[0].state, 'answered');
  assert.equal(s.board.done, true, 'answering does not put the board back into "being drawn"');
  assert.match((await wb(['memory'])).out, /What they asked on the board lately[\s\S]*why does most of the leaf come from one auction\?/);

  assert.equal((await (await page({ op: 'dismiss', map: 'supply', note: note.id })).json()).ok, true);
  assert.equal((await (await fetch(`${base}/api/state`)).json()).board.maps.find((m) => m.id === 'supply').notes.length, 0);
});

test('edits, undo and history work from the tool, where boxes sit is kept, and a view the investor stated survives everything', async () => {
  const state = await (await fetch(`${base}/api/state`)).json();
  const page = (body) => fetch(`${base}/api/page`, { method: 'POST', headers: { 'content-type': 'application/json', origin: base, 'x-whiteboard-page': state.page }, body: JSON.stringify(body) });
  await page({ op: 'layout', map: 'supply', pos: { leaf: { x: 0, y: 40 }, auction: { x: 408, y: 0 } } });
  await page({ op: 'layout', map: 'supply', pos: { leaf: { x: 999, y: 999 } } });
  const edit = await wb(['edit', '-', '--note', 'A second packing plant'], JSON.stringify({ map: 'supply', nodes: { add: [{ id: 'pack2', label: 'Second packing plant', kind: 'asset', col: 2, detail: 'A new plant in the south, opened to be nearer to the shops it serves.' }] }, edges: { add: [{ from: 'blend', to: 'pack2', label: 'packed at' }, { from: 'pack2', to: 'wh' }] } }));
  assert.equal(edit.code, 0, edit.err);
  assert.match(edit.out, /Supply chain map updated: one new box and two new links\. The earlier version is kept\./);
  let s = await (await fetch(`${base}/api/state`)).json();
  let supply = s.board.maps.find((m) => m.id === 'supply');
  assert.deepEqual(supply.pos.leaf, { x: 0, y: 40 }, 'the first place a box was given is the one that is kept');
  assert.ok(supply.nodes.some((n) => n.id === 'pack2'));
  assert.ok(s.history.length >= 7 && !('map' in s.history[0]), 'the page gets the list of changes, not every old map');
  assert.equal((await wb(['show'])).out.includes('"versions"'), false);

  const added = await wb(['view', 'add', 'I think shop-brand tea will take the cheap end of this market.', '--label', 'Shop brands take the low end']);
  assert.equal(added.code, 0, added.err);
  const resend = copy(sample.maps[5]);
  delete resend.sources;
  assert.equal((await wb(['map', '-'], JSON.stringify({ ...resend, summary: 'A redrawn Thesis map that does not mention the view the investor stated at all.' }))).code, 0);
  assert.equal((await wb(['edit', '-'], JSON.stringify({ map: 'thesis', nodes: { remove: ['v1'] } }))).code, 1);
  assert.equal((await wb(['undo', 'thesis'])).code, 0);
  assert.equal((await wb(['undo', 'supply'])).code, 0);
  s = await (await fetch(`${base}/api/state`)).json();
  supply = s.board.maps.find((m) => m.id === 'supply');
  assert.ok(!supply.nodes.some((n) => n.id === 'pack2'), 'undo took the new box away again');
  const mine = s.board.maps.find((m) => m.id === 'thesis').nodes.find((n) => n.id === 'v1');
  assert.equal(mine.detail, 'I think shop-brand tea will take the cheap end of this market.');
  const hist = await wb(['history', 'supply']);
  assert.match(hist.out, /Supply chain map put back/);
  assert.equal((await (await page({ op: 'restore', n: s.history.filter((v) => v.mapId === 'supply').at(-2).n })).json()).ok, true, 'the investor can put a version back from the page');
  assert.ok((await (await fetch(`${base}/api/state`)).json()).board.maps.find((m) => m.id === 'supply').nodes.some((n) => n.id === 'pack2'));

  // The view outlives the board: drawing the company again brings it back, in the same words.
  const again = await wb(['new', 'Brightleaf Tea', '--ticker', 'BLEAF', '--line', 'Sells tea.']);
  assert.match(again.out, /already holds a view of their own[\s\S]*shop-brand tea will take the cheap end/);
  // It is also there on an older board of the same company, which was saved before it was stated.
  const older = (await (await fetch(`${base}/api/state`)).json()).board.id;
  assert.equal((await wb(['clear'])).code, 0);
  const file = path.join(home, 'boards', `${s.board.id}.json`);
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  saved.views = [];
  saved.maps.find((m) => m.id === 'thesis').nodes = saved.maps.find((m) => m.id === 'thesis').nodes.filter((n) => n.kind !== 'yours');
  fs.writeFileSync(file, JSON.stringify(saved));
  assert.equal((await wb(['load', s.board.id])).code, 0);
  const back = (await (await fetch(`${base}/api/state`)).json()).board;
  assert.ok(back.maps.find((m) => m.id === 'thesis').nodes.some((n) => n.kind === 'yours' && /shop-brand tea/.test(n.detail)), 'a view follows the company, not one board');
  assert.ok(older !== back.id);

  assert.equal((await wb(['view', 'withdraw', 'v1', '--because', 'I no longer think that'])).code, 0);
  const kept = JSON.parse(fs.readFileSync(path.join(home, 'views.json'), 'utf8')).bleaf;
  assert.equal(kept.length, 1);
  assert.equal(kept[0].withdrawn, true);
  assert.ok(kept[0].log.some((l) => l.what === 'stated') && kept[0].log.some((l) => l.what === 'withdrawn'), 'withdrawing keeps the history of what was said');
  assert.equal((await wb(['clear'])).code, 0);
});

test('a board saved before versions, views and chat existed still opens and can be edited', async () => {
  const old = { id: 'oldco-2026-01-01-abcd', company: { name: 'Oldco', ticker: 'OLD', exchange: '', line: 'Sells things.' }, agent: 'claude', status: '', startedAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', done: true, sample: false, unchecked: false, maps: [], sources: [{ id: 'ar25', title: 'Annual report', url: 'https://example.com/ar', publisher: 'Oldco', date: '2025-06-30' }], followUps: [] };
  const b = newBoard({ name: 'x' });
  for (const m of sample.maps) putMap(b, m);
  old.maps = b.maps.map(({ notes, pos, changed, ...m }) => ({ ...m, nodes: m.nodes.map(({ fact, was, ...n }) => n), edges: m.edges.map(({ basis, ...e }) => e) }));
  fs.writeFileSync(path.join(home, 'boards', `${old.id}.json`), JSON.stringify(old));
  assert.equal((await wb(['load', old.id])).code, 0);
  assert.match((await wb(['history'])).out, /Thesis map drawn/);
  const edit = await wb(['edit', '-'], JSON.stringify({ map: 'business', nodes: { update: [{ id: 'dist', sub: 'About 400 of them' }] } }));
  assert.equal(edit.code, 0, edit.err);
  assert.match((await wb(['check'])).out, /Figures: \d+ reported/);
  assert.equal((await wb(['clear'])).code, 0);
});

test('the sample is drawn like a real company but is never saved or remembered', async () => {
  const before = fs.readdirSync(path.join(home, 'boards')).sort();
  const r = await wb(['sample', '--pause', '0']);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /not saved and not added to the investor's memory/);
  const s = await (await fetch(`${base}/api/state`)).json();
  assert.equal(s.board.sample, true);
  assert.equal(s.board.done, true);
  assert.equal(s.board.maps.length, 6);
  assert.deepEqual(fs.readdirSync(path.join(home, 'boards')).sort(), before);
  assert.equal(fs.readFileSync(path.join(home, 'history.jsonl'), 'utf8').trim().split('\n').length, 1);
  assert.equal((await wb(['clear'])).code, 0);
});

test('the page never turns text from the assistant into markup', () => {
  const js = fs.readFileSync(path.join(skill, 'assets', 'board.js'), 'utf8');
  for (const risky of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function']) assert.ok(!js.includes(risky), `board.js uses ${risky}`);
  assert.match(js, /\/\^https\?:/); // links are limited to web addresses
});

test('the commands in SKILL.md still work when the plugin is installed under a folder with a space in its name', async () => {
  const md = fs.readFileSync(path.join(skill, 'SKILL.md'), 'utf8');
  const body = md.slice(md.indexOf('\n---', 3)); // the frontmatter's permission pattern is not a shell command
  assert.ok(!/node \$\{CLAUDE_SKILL_DIR\}/.test(body), 'a command uses ${CLAUDE_SKILL_DIR} without double quotes');
  const inline = [...body.matchAll(/!`([^`]+)`/g)].map((m) => m[1]);
  assert.equal(inline.length, 2);
  const spaced = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'whiteboard-test-')), 'Application Support', 'whiteboard');
  fs.cpSync(skill, spaced, { recursive: true });
  // Claude Code pastes the folder's path in as plain text, then hands the line to a shell.
  const sh = async (line) => (await run('/bin/sh', ['-c', line.replaceAll('${CLAUDE_SKILL_DIR}', spaced)], { env })).stdout;
  try {
    assert.match(await sh(inline[0]), /^Whiteboard: http:\/\/127\.0\.0\.1:\d+/);
    assert.match(await sh(inline[1]), /# Investor profile/);
    assert.match(await sh('node "${CLAUDE_SKILL_DIR}/scripts/wb.mjs" status'), /^Whiteboard: http/);
  } finally { fs.rmSync(path.dirname(path.dirname(spaced)), { recursive: true, force: true }); }
});
